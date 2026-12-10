import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';

export const Logo = ({ className = '' }) => (
  <Link to="/" className={`flex items-center gap-2 ${className}`}>
    <div className="w-8 h-8 rounded-xl bg-sapphire-600 flex items-center justify-center text-white shadow-lg shadow-sapphire-500/30">
      <Sparkles size={20} />
    </div>
    <span className="text-xl font-bold tracking-tight text-sapphire-700 bg-clip-text text-transparent bg-gradient-to-r from-sapphire-600 to-sapphire-900">
      SapphireIQ<span className="text-sapphire-600 font-extrabold">Stays</span>
    </span>
  </Link>
);