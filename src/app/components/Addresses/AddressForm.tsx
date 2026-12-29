import { useState, useEffect, useCallback, useRef } from 'react';
import { useMutation } from '@apollo/client';
import { CREATE_ADDRESS } from '../graphql/mutation';
import { showToast } from '../../../../utils/toastify';

import { useSession } from "next-auth/react";
import { 
  MapPin, X, AlertTriangle, CheckCircle, Loader2, 
  Home, Briefcase, CreditCard, Package, Navigation,
  User, Phone, Map, Building, Globe, CheckSquare, Info,
  MapPinned, AlertCircle, Plus, LocateFixed, Pin, Search
} from 'lucide-react';

interface AddressFormProps {
  userId: string;
  onSuccess?: () => void;
  onCancel?: () => void;
  onAddressUpdate?: () => void;
}

interface FormData {
  type: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  isDefault: boolean;
  receiver: string;
  phone: string;
  lat: number | null;
  lng: number | null;
}

interface ReverseGeocodeResult {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

declare global {
  interface Window {
    google: any;
  }
}

export default function AddressForm({ userId, onSuccess, onCancel, onAddressUpdate }: AddressFormProps) {
  const { data: session, update } = useSession();
  const [formData, setFormData] = useState<FormData>({
    type: 'HOME',
    street: '',
    city: '',
    state: '',
    zipCode: '',
    country: '',
    isDefault: false,
    receiver: '',
    phone: '',
    lat: null,
    lng: null
  });

  const [isGeocoding, setIsGeocoding] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationStep, setLocationStep] = useState<'idle' | 'getting-location' | 'reverse-geocoding' | 'complete'>('idle');

  // ===== PIN LOCATION (MAP PICKER) STATES =====
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [isMapLoading, setIsMapLoading] = useState(false);
  const [isPinGeocoding, setIsPinGeocoding] = useState(false);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const googleMapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const autocompleteRef = useRef<any>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [createAddress, { loading, error }] = useMutation(CREATE_ADDRESS, {
    onError: (error) => {
      console.error('Mutation error:', error);
      setLocationError(error.message || 'Failed to save address. Please try again.');
    }
  });

  const reverseGeocodeWithGoogle = useCallback(async (lat: number, lng: number): Promise<ReverseGeocodeResult | null> => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) return null;

    try {
      const response = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${apiKey}`
      );
      const data = await response.json();

      if (data.status === 'OK' && data.results.length > 0) {
        const result = data.results[0];
        const addressComponents = result.address_components;
        
        let street = '', streetNumber = '', route = '', city = '', state = '', zipCode = '', country = '';

        addressComponents.forEach((component: any) => {
          const types = component.types;
          if (types.includes('street_number')) streetNumber = component.long_name;
          if (types.includes('route')) route = component.long_name;
          if (types.includes('locality')) city = component.long_name;
          if (types.includes('administrative_area_level_1')) state = component.short_name;
          if (types.includes('postal_code')) zipCode = component.long_name;
          if (types.includes('country')) country = component.long_name;
        });

        if (streetNumber && route) street = `${streetNumber} ${route}`;
        else if (route) street = route;

        return {
          street: street || result.formatted_address.split(',')[0],
          city, state, zipCode, country
        };
      }
      return null;
    } catch (error) {
      console.error('Google reverse geocoding error:', error);
      return null;
    }
  }, []);

  const reverseGeocodeWithOSM = useCallback(async (lat: number, lng: number): Promise<ReverseGeocodeResult | null> => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { headers: { 'Accept-Language': 'en', 'User-Agent': 'VendorCity/1.0' } }
      );
      const data = await response.json();

      if (data && data.address) {
        const address = data.address;
        let street = '';
        if (address.road) {
          street = address.road;
          if (address.house_number) street = `${address.house_number} ${street}`;
        } else if (address.pedestrian) street = address.pedestrian;
        else if (address.footway) street = address.footway;

        return {
          street: street || data.display_name.split(',')[0],
          city: address.city || address.town || address.village || address.municipality || '',
          state: address.state || '',
          zipCode: address.postcode || '',
          country: address.country || ''
        };
      }
      return null;
    } catch (error) {
      console.error('OSM reverse geocoding error:', error);
      return null;
    }
  }, []);

  const getCurrentLocation = useCallback((): Promise<{ lat: number; lng: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by your browser'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
        (error) => {
          let errorMessage = '';
          switch(error.code) {
            case error.PERMISSION_DENIED: errorMessage = 'Location permission denied. Please enable location access to add an address.'; break;
            case error.POSITION_UNAVAILABLE: errorMessage = 'Location unavailable. Please check your GPS or WiFi.'; break;
            case error.TIMEOUT: errorMessage = 'Location request timed out. Please try again.'; break;
            default: errorMessage = 'Failed to get your location. Please try again.';
          }
          reject(new Error(errorMessage));
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });
  }, []);

  const reverseGeocode = useCallback(async (lat: number, lng: number): Promise<ReverseGeocodeResult> => {
    setLocationStep('reverse-geocoding');
    const googleResult = await reverseGeocodeWithGoogle(lat, lng);
    if (googleResult) return googleResult;
    const osmResult = await reverseGeocodeWithOSM(lat, lng);
    if (osmResult) return osmResult;
    throw new Error('Could not get address from coordinates');
  }, [reverseGeocodeWithGoogle, reverseGeocodeWithOSM]);

  const handleGetCurrentLocation = useCallback(async () => {
    setIsGeocoding(true);
    setLocationError(null);
    setLocationStep('getting-location');
    try {
      const location = await getCurrentLocation();
      setFormData(prev => ({ ...prev, lat: location.lat, lng: location.lng }));
      const address = await reverseGeocode(location.lat, location.lng);
      setFormData(prev => ({
        ...prev,
        street: address.street, city: address.city, state: address.state,
        zipCode: address.zipCode, country: address.country
      }));
      setLocationStep('complete');
    } catch (err) {
      console.error('Location error:', err);
      setLocationError(err instanceof Error ? err.message : 'Failed to get location');
    } finally {
      setIsGeocoding(false);
    }
  }, [getCurrentLocation, reverseGeocode]);

  // ============================================================
  // PIN LOCATION: Load Google Maps script (with places library)
  // ============================================================
  const loadGoogleMapsScript = useCallback((): Promise<void> => {
    return new Promise((resolve, reject) => {
      const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
      if (!apiKey) { reject(new Error('Google Maps API key is not configured.')); return; }
      if (window.google && window.google.maps && window.google.maps.places) { resolve(); return; }

      const existingScript = document.querySelector(`script[src*="maps.googleapis.com/maps/api/js"]`);
      if (existingScript) {
        const checkInterval = setInterval(() => {
          if (window.google && window.google.maps && window.google.maps.places) {
            clearInterval(checkInterval); resolve();
          }
        }, 100);
        setTimeout(() => { clearInterval(checkInterval); reject(new Error('Google Maps script timeout')); }, 10000);
        return;
      }

      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Google Maps script'));
      document.head.appendChild(script);
    });
  }, []);

  // ============================================================
  // PIN LOCATION: Handle confirmed coordinates
  // ============================================================
  const handlePinConfirm = useCallback(async (lat: number, lng: number, closeAfter: boolean = false) => {
    setIsPinGeocoding(true);
    setLocationError(null);
    try {
      setFormData(prev => ({ ...prev, lat, lng }));
      const address = await reverseGeocode(lat, lng);
      setFormData(prev => ({
        ...prev,
        street: address.street, city: address.city, state: address.state,
        zipCode: address.zipCode, country: address.country
      }));
      setLocationStep('complete');
      if (closeAfter) {
        setShowMapPicker(false);
        showToast('Location pinned successfully!', 'success');
      }
    } catch (err) {
      console.error('Pin geocode error:', err);
      setLocationError(err instanceof Error ? err.message : 'Failed to get address for pinned location');
    } finally {
      setIsPinGeocoding(false);
    }
  }, [reverseGeocode]);

  // ============================================================
  // PIN LOCATION: Initialize map + Places Autocomplete (SMART)
  // ============================================================
  const initializeMap = useCallback(() => {
    if (!mapRef.current || !window.google?.maps) return;

    const defaultCenter = {
      lat: formData.lat ?? 14.5995,
      lng: formData.lng ?? 120.9842
    };

    const map = new window.google.maps.Map(mapRef.current, {
      center: defaultCenter,
      zoom: 16,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      gestureHandling: 'greedy'
    });
    googleMapRef.current = map;

    const marker = new window.google.maps.Marker({
      position: defaultCenter,
      map,
      draggable: true,
      animation: window.google.maps.Animation.DROP,
      title: 'Drag me to pin location'
    });
    markerRef.current = marker;

    marker.addListener('dragend', async (event: any) => {
      const lat = event.latLng.lat();
      const lng = event.latLng.lng();
      await handlePinConfirm(lat, lng, false);
    });

    map.addListener('click', async (event: any) => {
      const lat = event.latLng.lat();
      const lng = event.latLng.lng();
      marker.setPosition({ lat, lng });
      await handlePinConfirm(lat, lng, false);
    });

    // ============================================================
    // PINAKA-MATALINONG SEARCH: Places Autocomplete + Session Token
    // ============================================================
    if (searchInputRef.current && window.google?.maps?.places) {
      const places = window.google.maps.places;

      // Session token = isang billing charge per session (tipid!)
      const sessionToken = new places.AutocompleteSessionToken();

      const autocomplete = new places.Autocomplete(
        searchInputRef.current,
        {
          fields: ['formatted_address', 'geometry', 'name', 'address_components', 'place_id'],
          // Priority sa Philippines
          componentRestrictions: { country: 'ph' },
          // Bias sa current map center (mas malapit = mas priority)
          bounds: new window.google.maps.LatLngBounds(
            { lat: defaultCenter.lat - 0.15, lng: defaultCenter.lng - 0.15 },
            { lat: defaultCenter.lat + 0.15, lng: defaultCenter.lng + 0.15 }
          ),
          strictBounds: false,
          sessionToken: sessionToken,
          types: ['address'] // 'address' = eksaktong address; 'establishment' = landmarks
        }
      );

      autocompleteRef.current = autocomplete;

      autocomplete.addListener('place_changed', async () => {
        const place = autocomplete.getPlace();
        if (!place || !place.geometry || !place.geometry.location) {
          setLocationError('Pumili ng valid na address mula sa suggestions.');
          return;
        }

        const lat = place.geometry.location.lat();
        const lng = place.geometry.location.lng();

        // Move map + marker
        map.setCenter({ lat, lng });
        map.setZoom(17);
        marker.setPosition({ lat, lng });

        // Reverse geocode to fill address fields
        await handlePinConfirm(lat, lng, false);
      });
    }
  }, [formData.lat, formData.lng, handlePinConfirm]);

  const handleOpenMapPicker = useCallback(async () => {
    setLocationError(null);
    setIsMapLoading(true);
    setShowMapPicker(true);
    try {
      await loadGoogleMapsScript();
      setTimeout(() => {
        initializeMap();
        setIsMapLoading(false);
      }, 150);
    } catch (err) {
      console.error('Map load error:', err);
      setLocationError(err instanceof Error ? err.message : 'Failed to load map');
      setIsMapLoading(false);
      setShowMapPicker(false);
    }
  }, [loadGoogleMapsScript, initializeMap]);

  const handleConfirmPin = useCallback(async () => {
    if (!markerRef.current) return;
    const position = markerRef.current.getPosition();
    if (!position) return;
    await handlePinConfirm(position.lat(), position.lng(), true);
  }, [handlePinConfirm]);

  const handleCenterToMyLocation = useCallback(async () => {
    if (!googleMapRef.current || !markerRef.current) return;
    try {
      const loc = await getCurrentLocation();
      googleMapRef.current.setCenter({ lat: loc.lat, lng: loc.lng });
      googleMapRef.current.setZoom(17);
      markerRef.current.setPosition({ lat: loc.lat, lng: loc.lng });
      await handlePinConfirm(loc.lat, loc.lng, false);
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Failed to get your location');
    }
  }, [getCurrentLocation, handlePinConfirm]);

  useEffect(() => {
    if (!showMapPicker) {
      const t = setTimeout(() => {
        if (markerRef.current && window.google?.maps?.event) {
          window.google.maps.event.clearInstanceListeners(markerRef.current);
        }
        if (googleMapRef.current && window.google?.maps?.event) {
          window.google.maps.event.clearInstanceListeners(googleMapRef.current);
        }
        if (autocompleteRef.current && window.google?.maps?.event) {
          window.google.maps.event.clearInstanceListeners(autocompleteRef.current);
        }
        markerRef.current = null;
        googleMapRef.current = null;
        autocompleteRef.current = null;
      }, 300);
      return () => clearTimeout(t);
    }
  }, [showMapPicker]);

  useEffect(() => {
    if (showMapPicker) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => { document.body.style.overflow = ''; };
  }, [showMapPicker]);

  const validateForm = useCallback((): boolean => {
    if (!formData.lat || !formData.lng) {
      setLocationError('⚠️ CURRENT LOCATION IS REQUIRED. Please click "Get My Current Location" button above.');
      return false;
    }
    if (!formData.receiver.trim()) { setLocationError('Please enter receiver name'); return false; }
    if (!formData.phone.trim()) { setLocationError('Please enter phone number'); return false; }
    if (!formData.street.trim()) { setLocationError('Please enter street address'); return false; }
    if (!formData.city.trim()) { setLocationError('Please enter city'); return false; }
    if (!formData.state.trim()) { setLocationError('Please enter state/province'); return false; }
    if (!formData.zipCode.trim()) { setLocationError('Please enter ZIP code'); return false; }
    if (!formData.country.trim()) { setLocationError('Please enter country'); return false; }
    return true;
  }, [formData]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setLocationError(null);
    if (!validateForm()) return;
    try {
      const result = await createAddress({
        variables: {
          input: {
            userId, type: formData.type, street: formData.street, city: formData.city,
            state: formData.state, zipCode: formData.zipCode, country: formData.country,
            isDefault: formData.isDefault, receiver: formData.receiver, phone: formData.phone,
            lat: formData.lat, lng: formData.lng
          },
        },
        context: { headers: { Authorization: `Bearer ${session?.serverToken}` } },
      });

      const statusText = result.data?.createAddress?.statusText;
      if (statusText === "Address added and set as default successfully") {
        showToast("Address added and set as your default address!","success");
        if (result.data?.createAddress?.token) {
          await update({ ...session, serverToken: result.data.createAddress.token });
        }
        onSuccess?.(); onAddressUpdate?.();
      } else if (statusText === "Address added but not set as default because you have active orders") {
        showToast("Address saved! However, it was not set as default because you have active orders.","warning");
        onSuccess?.(); onAddressUpdate?.();
      } else if (statusText === "Address added successfully") {
        showToast("Address added to your address book","success");
        onSuccess?.(); onAddressUpdate?.();
      } else {
        showToast("Address saved successfully!","success");
        onSuccess?.(); onAddressUpdate?.();
      }
    } catch (err: any) {
      console.error('Error creating address:', err);
      if (err.message?.includes("token") || err.message?.includes("unauthorized")) {
        setLocationError('Session expired. Please refresh the page and login again.');
        showToast("Session expired. Please refresh and try again.","error");
      } else if (err.message?.includes("active orders")) {
        setLocationError(err.message); showToast(err.message,"warning");
      } else {
        setLocationError(err.message || 'Failed to save address. Please try again.');
        showToast(err.message || "Failed to save address","error");
      }
    }
  }, [createAddress, formData, onSuccess, onAddressUpdate, session, update, userId, validateForm]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      setFormData(prev => ({ ...prev, [name]: (e.target as HTMLInputElement).checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
    if (locationError && locationError.includes('CURRENT LOCATION')) setLocationError(null);
  }, [locationError]);

  if (!session) {
    return (
      <div className="w-full max-w-3xl mx-auto bg-white rounded-lg shadow-lg overflow-hidden">
        <div className="p-8 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto" />
          <p className="mt-3 text-gray-600">Loading session...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="w-full max-w-3xl mx-auto bg-white rounded-lg shadow-lg overflow-hidden">
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="p-1.5 sm:p-2 bg-white/10 rounded-lg">
                <MapPin className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-white">Add New Address</h2>
                <p className="text-blue-100 text-xs sm:text-sm mt-0.5">Location verification required</p>
              </div>
            </div>
            {onCancel && (
              <button onClick={onCancel} className="p-1.5 sm:p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-all">
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-4 sm:px-6 sm:py-6">
          {process.env.NODE_ENV === 'development' && session?.serverToken && (
            <div className="mb-3 p-2 bg-gray-100 rounded text-xs text-gray-600 truncate">
              Token: {session.serverToken.substring(0, 50)}...
            </div>
          )}

          {(!formData.lat || !formData.lng) && (
            <div className="mb-3 p-3 bg-red-50 border-2 border-red-400 rounded-lg">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-red-800">Location Required</h3>
                  <p className="text-xs text-red-700 mt-0.5">You must provide your current location to add an address.</p>
                </div>
              </div>
            </div>
          )}

          {(formData.lat || formData.lng) && (
            <div className="mb-3 p-3 bg-blue-50 border-2 border-blue-400 rounded-lg">
              <div className="flex items-start gap-2">
                <Info className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-blue-800">Complete Your Address</h3>
                  <p className="text-xs text-blue-700 mt-0.5">
                    If you reside in an apartment, condominium, or multi-unit building, please provide your full address including unit, suite, or house number by editing street address input
                  </p>
                </div>
              </div>
            </div>
          )}
          
          {formData.lat && formData.lng && (
            <div className="mb-3 p-2 bg-green-50 border border-green-300 rounded-lg">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-xs sm:text-sm text-green-700">Location verified</span>
                </div>
                <div className="text-xs text-green-600 font-mono">
                  {formData.lat.toFixed(4)}°, {formData.lng.toFixed(4)}°
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 mb-4">
            <button
              type="button"
              onClick={handleGetCurrentLocation}
              disabled={isGeocoding}
              className={`
                w-full py-3 px-4 rounded-lg font-semibold text-white shadow-md transition-all
                ${!formData.lat || !formData.lng 
                  ? 'bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 animate-pulse' 
                  : 'bg-gradient-to-r from-green-600 to-green-700 hover:from-green-700 hover:to-green-800'
                }
                ${isGeocoding ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}
                focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500
              `}
            >
              {isGeocoding ? (
                <div className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-sm">
                    {locationStep === 'getting-location' && 'Getting your location...'}
                    {locationStep === 'reverse-geocoding' && 'Converting to address...'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <LocateFixed className="w-4 h-4" />
                  <span className="text-sm">
                    {!formData.lat || !formData.lng 
                      ? 'GET MY CURRENT LOCATION (REQUIRED)' 
                      : 'UPDATE MY LOCATION'}
                  </span>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenMapPicker}
              disabled={isMapLoading}
              className={`
                w-full py-3 px-4 rounded-lg font-semibold text-white shadow-md transition-all
                bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800
                ${isMapLoading ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}
                focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500
              `}
            >
              {isMapLoading ? (
                <div className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-sm">Loading map...</span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <Pin className="w-4 h-4" />
                  <span className="text-sm">PIN LOCATION ON MAP</span>
                </div>
              )}
            </button>
          </div>

          {locationError && (
            <div className="mb-3 p-2 bg-red-50 border-l-4 border-red-500 rounded text-xs text-red-700">
              {locationError}
            </div>
          )}

          {error && (
            <div className="mb-3 p-2 bg-red-50 border-l-4 border-red-500 rounded text-xs text-red-700">
              Error: {error.message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
            <div className={(!formData.lat || !formData.lng) ? 'opacity-50 pointer-events-none' : ''}>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">Address Type *</label>
                <select
                  name="type" value={formData.type} onChange={handleChange}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                >
                  <option value="HOME">🏠 Home</option>
                  <option value="WORK">💼 Work</option>
                  <option value="BILLING">💰 Billing</option>
                  <option value="SHIPPING">📦 Shipping</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">Receiver Name *</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text" name="receiver" value={formData.receiver} onChange={handleChange}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Full name" required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">Phone Number *</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="tel" name="phone" value={formData.phone} onChange={handleChange}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="+00 000 000 0000" required
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">Street Address *</label>
                <div className="relative">
                  <Map className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text" name="street" value={formData.street} onChange={handleChange}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="House number and street name" required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">City *</label>
                  <div className="relative">
                    <Building className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text" name="city" value={formData.city} onChange={handleChange}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="City" required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">State/Province *</label>
                  <input
                    type="text" name="state" value={formData.state} onChange={handleChange}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="State" required
                  />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">ZIP Code *</label>
                  <input
                    type="text" name="zipCode" value={formData.zipCode} onChange={handleChange}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="ZIP code" required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-semibold text-gray-700 mb-1.5">Country *</label>
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text" name="country" value={formData.country} onChange={handleChange}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Country" required
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2 mb-4">
                <input
                  type="checkbox" id="isDefault" name="isDefault" checked={formData.isDefault} onChange={handleChange}
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                <label htmlFor="isDefault" className="text-xs sm:text-sm text-gray-700 flex items-center gap-1">
                  <CheckSquare className="w-3.5 h-3.5" /> Set as default address
                </label>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 pt-3">
              <button
                type="submit"
                disabled={loading || !formData.lat || !formData.lng}
                className={`
                  flex-1 py-2.5 px-4 rounded-lg font-medium transition-all text-sm flex items-center justify-center gap-2
                  ${formData.lat && formData.lng && !loading
                    ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white hover:from-blue-700 hover:to-blue-800 cursor-pointer'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                  }
                `}
              >
                {!formData.lat || !formData.lng ? (
                  <><AlertCircle className="w-4 h-4" /><span>GET LOCATION FIRST</span></>
                ) : loading ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /><span>Adding Address...</span></>
                ) : (
                  <><Plus className="w-4 h-4" /><span>Add Address</span></>
                )}
              </button>
              {onCancel && (
                <button
                  type="button" onClick={onCancel}
                  className="flex-1 bg-gray-100 text-gray-700 py-2.5 px-4 rounded-lg hover:bg-gray-200 transition-all font-medium text-sm"
                >
                  Cancel
                </button>
              )}
            </div>

            {(!formData.lat || !formData.lng) && (
              <div className="text-center p-2 bg-yellow-50 rounded-lg">
                <p className="text-xs text-yellow-800 flex items-center justify-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  You must click <strong>GET MY CURRENT LOCATION</strong> before saving this address
                </p>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* ============================================================
          MAP PICKER MODAL (PIN LOCATION) + SMART SEARCH BOX
          ============================================================ */}
      {showMapPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pin className="w-5 h-5 text-white" />
                <h3 className="text-base sm:text-lg font-bold text-white">Pin Your Location</h3>
              </div>
              <button
                onClick={() => setShowMapPicker(false)}
                className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-3 sm:p-4 flex-1 overflow-hidden flex flex-col">
              {/* ===== PINAKA-MATALINONG SEARCH BOX ===== */}
              <div className="mb-3">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Search address or place
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Hal. 123 Ayala Ave, Makati o Starbucks BGC"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {/* Clear button */}
                  <button
                    type="button"
                    onClick={() => {
                      if (searchInputRef.current) {
                        searchInputRef.current.value = '';
                        searchInputRef.current.focus();
                      }
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 mt-1 flex items-center gap-1">
                  <Info className="w-3 h-3" />
                  Smart search: landmarks, streets, at establishments — pumili mula sa suggestions.
                </p>
              </div>

              <p className="text-xs sm:text-sm text-gray-600 mb-2 flex items-center gap-1">
                <Info className="w-4 h-4 text-indigo-600" />
                I-drag ang pin o i-click ang mapa para pumili ng eksaktong lokasyon.
              </p>

              <div className="relative flex-1 min-h-[300px] sm:min-h-[400px] rounded-lg overflow-hidden border border-gray-300">
                {isMapLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gray-100 z-10">
                    <div className="text-center">
                      <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
                      <p className="mt-2 text-sm text-gray-600">Loading map...</p>
                    </div>
                  </div>
                )}
                <div ref={mapRef} className="w-full h-full min-h-[300px] sm:min-h-[400px]" />
              </div>

              {/* Current pin info */}
              <div className="mt-3 p-2 bg-indigo-50 border border-indigo-200 rounded-lg text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-indigo-700 font-medium flex items-center gap-1">
                    <MapPinned className="w-4 h-4" /> Pinned coordinates:
                  </span>
                  <span className="text-indigo-800 font-mono">
                    {formData.lat ? `${formData.lat.toFixed(5)}°, ${formData.lng?.toFixed(5)}°` : 'Wala pa'}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-3 sm:px-4 py-3 bg-gray-50 border-t border-gray-200 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleCenterToMyLocation}
                disabled={isPinGeocoding}
                className="flex-1 py-2.5 px-4 rounded-lg font-medium text-sm bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <LocateFixed className="w-4 h-4" />
                <span>Gamitin ang GPS ko</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmPin}
                disabled={isPinGeocoding}
                className="flex-1 py-2.5 px-4 rounded-lg font-medium text-sm bg-gradient-to-r from-indigo-600 to-indigo-700 text-white hover:from-indigo-700 hover:to-indigo-800 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isPinGeocoding ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /><span>Saving...</span></>
                ) : (
                  <><CheckCircle className="w-4 h-4" /><span>Confirm Pin</span></>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
