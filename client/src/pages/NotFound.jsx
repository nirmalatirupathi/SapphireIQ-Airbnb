import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';

export const NotFound = () => (
  <div className="min-h-screen pt-20 flex flex-col items-center justify-center text-center bg-gray-50 px-4">
    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4 text-gray-400">
      <MapPin size={32} />
    </div>
    <h1 className="text-3xl font-bold text-gray-900 mb-2">Page not found</h1>
    <p className="text-gray-600 mb-8">The page you're looking for doesn't exist.</p>
    <Link to="/" className="btn-primary">Back to home</Link>
  </div>
);