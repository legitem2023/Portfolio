'use client';

import React, { useMemo, useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@apollo/client';
import { useDispatch, useSelector } from 'react-redux';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Swiper as SwiperType } from 'swiper';
import { Navigation, Pagination, Autoplay } from 'swiper/modules';
import { setActiveIndex } from '../../../Redux/activeIndexSlice';
import { setCategoryFilter } from '../../../Redux/searchSlice';
import { GETCATEGORY } from './graphql/query';
import { showToast } from '../../../utils/toastify';
import Image from 'next/image';

// Swiper styles
import 'swiper/css';
import 'swiper/css/navigation';
import 'swiper/css/pagination';

// ============================================================
// SwiperComponent (dating nasa ./SwiperComponent)
// ============================================================

export interface category {
  id: string;
  name: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: string;
  items: string;
  productCount: number;
  variantCount: number;
  status: 'Active' | 'Inactive';
  parentId?: string;
}

interface SwiperComponentProps {
  initialCategories: category[];
  slidesPerView?: number;
  spaceBetween?: number;
  navigation?: boolean;
  pagination?: boolean;
  loop?: boolean;
  autoplay?: boolean;
  renderSlide: (category: category, index: number) => React.ReactNode;
  showStatusBadge?: boolean;
  showProductCount?: boolean;
  className?: string;
  onSwiper?: (swiper: SwiperType) => void; // 👈 dinagdag
}

const SwiperComponent: React.FC<SwiperComponentProps> = ({
  initialCategories,
  slidesPerView = 4,
  spaceBetween = 8,
  navigation = false,
  pagination = false,
  loop = true,
  autoplay = false,
  renderSlide,
  showStatusBadge = false,
  showProductCount = false,
  className = '',
  onSwiper, // 👈 dinagdag
}) => {
  const swiperRef = useRef<SwiperType | null>(null);

  // 👇 dinagdag — para ma-forward ang swiper instance sa parent
  const handleSwiper = useCallback(
    (swiper: SwiperType) => {
      swiperRef.current = swiper;
      if (onSwiper) {
        onSwiper(swiper);
      }
    },
    [onSwiper]
  );

  useEffect(() => {
    return () => {
      swiperRef.current = null;
    };
  }, []);

  if (!initialCategories || initialCategories.length === 0) {
    return null;
  }

  return (
    <Swiper
      onSwiper={handleSwiper} // 👈 dinagdag
      modules={[Navigation, Pagination, Autoplay]}
      slidesPerView={slidesPerView}
      spaceBetween={spaceBetween}
      navigation={navigation}
      pagination={pagination ? { clickable: true } : false}
      loop={loop}
      autoplay={
        autoplay ? { delay: 3000, disableOnInteraction: false } : false
      }
      breakpoints={{
        320: { slidesPerView: 2, spaceBetween: 6 },
        640: { slidesPerView: 3, spaceBetween: 8 },
        768: { slidesPerView: 3, spaceBetween: 8 },
        1024: { slidesPerView: 4, spaceBetween: 8 },
      }}
      className={className}
    >
      {initialCategories.map((cat, index) => (
        <SwiperSlide key={cat.id} data-swiper-slide-index={index}>
          {renderSlide(cat, index)}
        </SwiperSlide>
      ))}
    </Swiper>
  );
};

// ============================================================
// CategoryPage
// ============================================================

interface GraphQLCategory {
  id: string;
  name: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: string;
  variantCount: number;
}

interface CategoriesResponse {
  categories: GraphQLCategory[];
}

const CategoryPage: React.FC = () => {
  const dispatch = useDispatch();
  const isMounted = useRef(true);
  const swiperRef = useRef<SwiperType | null>(null); // 👈 dinagdag

  // Get current category filter from Redux
  const categoryFilter = useSelector((state: any) => state.search.categoryFilter);

  const { loading, error, data } = useQuery<CategoriesResponse>(GETCATEGORY, {
    fetchPolicy: 'cache-first',
    notifyOnNetworkStatusChange: false,
  });

  // Cleanup on unmount
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      swiperRef.current = null; // 👈 dinagdag
    };
  }, []);

  const categories = useMemo(() => {
    if (!data?.categories) return [];

    return data.categories.map((cat: GraphQLCategory) => ({
      id: cat.id,
      name: cat.name,
      description: cat.description,
      image: cat.image || '/NoImage.webp',
      isActive: cat.isActive,
      createdAt: cat.createdAt,
      items: '0 items',
      productCount: 0,
      variantCount: cat.variantCount,
      status: cat.isActive ? ('Active' as const) : ('Inactive' as const),
      parentId: undefined,
    }));
  }, [data]);

  // 👇 dinagdag — slide ang item sa unahan
  const slideToFront = useCallback((index: number) => {
    const swiper = swiperRef.current;
    if (!swiper) return;

    if (swiper.params.loop) {
      swiper.slideToLoop(index, 400);
    } else {
      swiper.slideTo(index, 400);
    }
  }, []);

  const handleCategoryClick = useCallback(
    (categoryId: string, variantCount: number, index: number) => { // 👈 dinagdag ang index
      if (variantCount < 1) {
        showToast('This category has no items available', 'error');
        return;
      }

      if (isMounted.current) {
        dispatch(setCategoryFilter(categoryId));
        dispatch(setActiveIndex(2));
        slideToFront(index); // 👈 dinagdag
      }
    },
    [dispatch, slideToFront]
  );

  const handleImageError = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    if (isMounted.current) {
      e.currentTarget.src = '/NoImage.webp';
    }
  }, []);

  const renderCompactCard = useCallback(
    (category: category, index: number) => {
      // Check if this category matches the current filter
      const isActiveFilter = categoryFilter === category.id;
      const hasVariants = category.variantCount > 0;

      return (
        <div
          className="group backdrop-blur-md shadow-md transition-all duration-300 hover:shadow-xl border border-gray-100/50 flex flex-col h-full"
          style={{
            border: 'solid 1px transparent',
            borderRadius: '1px',
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.8) 0%, rgba(200,180,255,0.5) 100%)',
            backdropFilter: 'blur(3px)',
            WebkitBackdropFilter: 'blur(3px)',
          }}
          onClick={() => handleCategoryClick(category.id, category.variantCount, index)} // 👈 dinagdag ang index
        >
          <div className="relative aspect-[1/1] bg-gray-50">
            <div className="relative h-full w-full">
              <Image
                src={category.image}
                alt={category.name}
                fill
                quality={25}
                className={`object-cover ${!hasVariants ? 'grayscale' : ''}`}
                loading="lazy"
                priority={index < 4}
                sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                onError={handleImageError}
              />
            </div>
            {/* Pulsing indicator – pure green, only opacity changes */}
            <div className="absolute top-1 right-1">
              <div
                className={`w-2 h-2 rounded-full ${
                  !hasVariants
                    ? 'bg-red-500'
                    : isActiveFilter
                    ? 'bg-green-500 animate-pulse-green'
                    : 'bg-green-500'
                }`}
              />
            </div>
          </div>

          <div className="p-1.5">
            <h4 className="font-medium text-gray-800 text-xs truncate">
              {category.name}
            </h4>
            <div className="flex justify-between items-center mt-0.5">
              <span className="text-xs text-gray-500">
                {category.variantCount} items
              </span>
              <span className="text-xs text-blue-600 font-medium">→</span>
            </div>
          </div>
        </div>
      );
    },
    [handleCategoryClick, handleImageError, categoryFilter]
  );

  // Prevent memory leaks by clearing any pending state updates
  useEffect(() => {
    return () => {
      if (!isMounted.current) {
        // Additional cleanup if needed
      }
    };
  }, []);

  if (loading) {
    return <ShimmerLoader />;
  }

  if (error) {
    console.error('GraphQL Error:', error);
    return (
      <div className="container mx-auto p-0">
        <div className="text-center text-red-600 p-4">
          Error loading categories. Please try again later.
        </div>
      </div>
    );
  }

  if (!categories.length) {
    return (
      <div className="container mx-auto p-0">
        <div className="text-center p-4">
          <div className="text-gray-500 mb-2">No categories found</div>
          <button
            onClick={() => window.location.reload()}
            className="text-blue-600 hover:text-blue-800 text-sm font-medium"
          >
            Refresh
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        @keyframes pulseGreenOpacity {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        .animate-pulse-green {
          animation: pulseGreenOpacity 1s ease-in-out infinite;
        }
      `}</style>
      <div className="container mx-auto p-0">
        <SwiperComponent
          initialCategories={categories}
          slidesPerView={4}
          spaceBetween={8}
          navigation={false}
          pagination={false}
          loop={true}
          renderSlide={renderCompactCard}
          showStatusBadge={false}
          showProductCount={false}
          className="compact-swiper"
          onSwiper={(swiper) => {
            swiperRef.current = swiper; // 👈 dinagdag
          }}
        />
      </div>
    </>
  );
};

// ============================================================
// ShimmerLoader
// ============================================================

const ShimmerLoader = () => {
  const shimmerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (shimmerRef.current) {
        // Cancel any pending animations if needed
      }
    };
  }, []);

  return (
    <div className="container mx-auto p-0" ref={shimmerRef}>
      <div className="grid grid-cols-4 gap-2 p-0">
        {[...Array(4)].map((_, index) => (
          <div
            key={index}
            className="bg-white shadow-sm border border-gray-100 overflow-hidden"
          >
            <div className="relative aspect-[1/1] bg-gray-200">
              <div className="shimmer absolute inset-0"></div>
            </div>
            <div className="p-1.5">
              <div className="h-4 bg-gray-200 rounded mb-1 shimmer"></div>
              <div className="flex justify-between items-center mt-0.5">
                <div className="h-3 w-12 bg-gray-200 rounded shimmer"></div>
                <div className="h-3 w-3 bg-gray-200 rounded shimmer"></div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CategoryPage;
