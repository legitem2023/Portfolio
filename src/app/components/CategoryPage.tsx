
'use client';

import React, {
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';

import { useQuery } from '@apollo/client';
import { useDispatch, useSelector } from 'react-redux';
import type { Swiper as SwiperType } from 'swiper';

import SwiperComponent, { category } from './SwiperComponent';

import { setActiveIndex } from '../../../Redux/activeIndexSlice';
import { setCategoryFilter } from '../../../Redux/searchSlice';
import { GETCATEGORY } from './graphql/query';
import { showToast } from '../../../utils/toastify';

import Image from 'next/image';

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

  // Swiper instance
  const swiperRef = useRef<SwiperType | null>(null);

  // Pending transition callback
  const pendingTransitionRef = useRef<(() => void) | null>(null);

  // Current category filter
  const categoryFilter = useSelector(
    (state: any) => state.search.categoryFilter
  );

  const { loading, error, data } = useQuery<CategoriesResponse>(
    GETCATEGORY,
    {
      fetchPolicy: 'cache-first',
      notifyOnNetworkStatusChange: false,
    }
  );

  // Cleanup
  useEffect(() => {
    isMounted.current = true;

    return () => {
      isMounted.current = false;

      const swiper = swiperRef.current;

      if (swiper && !swiper.destroyed && pendingTransitionRef.current) {
        swiper.off(
          'transitionEnd',
          pendingTransitionRef.current
        );
      }

      pendingTransitionRef.current = null;
      swiperRef.current = null;
    };
  }, []);

  // Store Swiper instance
  const handleSwiper = useCallback((swiper: SwiperType) => {
    swiperRef.current = swiper;
  }, []);

  // Categories data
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
      status: cat.isActive
        ? 'Active' as const
        : 'Inactive' as const,
      parentId: undefined,
    }));
  }, [data]);

  // Navigate to category after Swiper animation
  const handleCategoryClick = useCallback(
    (
      categoryId: string,
      variantCount: number,
      index: number
    ) => {
      if (variantCount < 1) {
        showToast(
          'This category has no items available',
          'error'
        );
        return;
      }

      const swiper = swiperRef.current;

      if (!swiper || swiper.destroyed) {
        dispatch(setCategoryFilter(categoryId));
        dispatch(setActiveIndex(2));
        return;
      }

      // Remove previous pending transition
      if (pendingTransitionRef.current) {
        swiper.off(
          'transitionEnd',
          pendingTransitionRef.current
        );

        pendingTransitionRef.current = null;
      }

      // Already at the selected category
      if (swiper.realIndex === index && !swiper.animating) {
        dispatch(setCategoryFilter(categoryId));
        dispatch(setActiveIndex(2));
        return;
      }

      // Wait for slide animation to finish
      const handleTransitionEnd = () => {
        pendingTransitionRef.current = null;

        if (!isMounted.current) return;

        dispatch(setCategoryFilter(categoryId));
        dispatch(setActiveIndex(2));
      };

      pendingTransitionRef.current = handleTransitionEnd;

      swiper.once(
        'transitionEnd',
        handleTransitionEnd
      );

      // Move clicked category to the first position
      swiper.slideToLoop(index, 500);
    },
    [dispatch]
  );

  // Image fallback
  const handleImageError = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (isMounted.current) {
        e.currentTarget.src = '/NoImage.webp';
      }
    },
    []
  );

  // Render category card
  const renderCompactCard = useCallback(
    (category: category, index: number) => {
      const isActiveFilter =
        categoryFilter === category.id;

      const hasVariants = category.variantCount > 0;

      return (
        <div
          key={category.id}
          className="
            group
            backdrop-blur-md
            shadow-md
            transition-all
            duration-300
            hover:shadow-xl
            border
            border-gray-100/50
            flex
            flex-col
            h-full
            cursor-pointer
          "
          style={{
            border: 'solid 1px transparent',
            borderRadius: '1px',
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.8) 0%, rgba(200,180,255,0.5) 100%)',
            backdropFilter: 'blur(3px)',
            WebkitBackdropFilter: 'blur(3px)',
          }}
          onClick={() =>
            handleCategoryClick(
              category.id,
              category.variantCount,
              index
            )
          }
        >
          <div className="relative aspect-[1/1] bg-gray-50">
            <div className="relative h-full w-full">
              <Image
                src={category.image}
                alt={category.name}
                fill
                quality={25}
                className={`object-cover ${
                  !hasVariants ? 'grayscale' : ''
                }`}
                loading="lazy"
                priority={index < 4}
                sizes="
                  (max-width: 640px) 50vw,
                  (max-width: 768px) 33vw,
                  25vw
                "
                onError={handleImageError}
              />
            </div>

            {/* Status indicator */}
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

          {/* Category details */}
          <div className="p-1.5">
            <h4 className="font-medium text-gray-800 text-xs truncate">
              {category.name}
            </h4>

            <div className="flex justify-between items-center mt-0.5">
              <span className="text-xs text-gray-500">
                {category.variantCount} items
              </span>

              <span className="text-xs text-blue-600 font-medium">
                →
              </span>
            </div>
          </div>
        </div>
      );
    },
    [
      handleCategoryClick,
      handleImageError,
      categoryFilter,
    ]
  );

  // Loading
  if (loading) {
    return <ShimmerLoader />;
  }

  // Error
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

  // Empty categories
  if (!categories.length) {
    return (
      <div className="container mx-auto p-0">
        <div className="text-center p-4">
          <div className="text-gray-500 mb-2">
            No categories found
          </div>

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
      <style jsx global>{`
        @keyframes pulseGreenOpacity {
          0%, 100% {
            opacity: 1;
          }

          50% {
            opacity: 0.4;
          }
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
          onSwiper={handleSwiper}
        />
      </div>
    </>
  );
};

// Shimmer Loader
const ShimmerLoader: React.FC = () => {
  const shimmerRef = useRef<HTMLDivElement>(null);

  return (
    <div
      className="container mx-auto p-0"
      ref={shimmerRef}
    >
      <div className="grid grid-cols-4 gap-2 p-0">
        {[...Array(4)].map((_, index) => (
          <div
            key={index}
            className="bg-white shadow-sm border border-gray-100 overflow-hidden"
          >
            <div className="relative aspect-[1/1] bg-gray-200">
              <div className="shimmer absolute inset-0" />
            </div>

            <div className="p-1.5">
              <div className="h-4 bg-gray-200 rounded mb-1 shimmer" />

              <div className="flex justify-between items-center mt-0.5">
                <div className="h-3 w-12 bg-gray-200 rounded shimmer" />
                <div className="h-3 w-3 bg-gray-200 rounded shimmer" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CategoryPage;
