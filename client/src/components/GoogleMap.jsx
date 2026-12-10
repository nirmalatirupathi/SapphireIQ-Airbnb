import { useEffect, useRef, useState } from 'react';

export const GoogleMap = ({ containerStyle, center, zoom = 15, onLoad }) => {
  const mapRef = useRef(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      console.warn('VITE_GOOGLE_MAPS_API_KEY not configured');
      return;
    }

    // Load Google Maps script if not already loaded
    if (!window.google || !window.google.maps) {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        setIsLoaded(true);
      };
      document.head.appendChild(script);
    } else {
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !window.google || !window.google.maps) return;

    const map = new window.google.maps.Map(mapRef.current, {
      center: center || { lat: 40.7128, lng: -74.006 },
      zoom,
    });

    new window.google.maps.Marker({
      position: center || { lat: 40.7128, lng: -74.006 },
      map,
    });

    if (onLoad) onLoad(map);

    mapRef.current = map;

    return () => {
      // Map will be garbage collected when component unmounts
    };
  }, [isLoaded, center, zoom, onLoad]);

  return <div ref={mapRef} style={{ width: '100%', height: '100%', ...containerStyle }} />;
};

export const usePlacesAutocomplete = (inputRef, onPlaceChanged) => {
  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey || !window.google || !window.google.maps || !inputRef.current) return;

    const autocomplete = new window.google.maps.places.Autocomplete(inputRef.current, {
      fields: ['formatted_address', 'geometry', 'address_components', 'name'],
      types: ['geocode'],
    });

    autocomplete.addListener('place_changed', () => {
      const place = autocomplete.getPlace();
      if (place.geometry) {
        onPlaceChanged({
          address: place.formatted_address || '',
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
          name: place.name || '',
          addressComponents: place.address_components || [],
        });
      }
    });

    return () => {
      // Autocomplete is tied to the input element, cleaned up when input is removed
    };
  }, [inputRef, onPlaceChanged]);
};