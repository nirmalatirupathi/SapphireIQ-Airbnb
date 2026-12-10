import { Link } from 'react-router-dom';
import { Sparkles, Mail, MapPin, Phone, Clock } from 'lucide-react';

export const Footer = () => (
  <footer className="bg-sapphire-900 text-white pt-12 pb-8">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
        <div className="col-span-1 md:col-span-1">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-7 h-7 rounded bg-sapphire-500 flex items-center justify-center text-white">
              <Sparkles size={16} />
            </div>
            <span className="text-xl font-bold text-sapphire-300">SapphireIQ Stays</span>
          </div>
          <p className="text-gray-400 text-sm leading-relaxed max-w-xs">
            Premium accommodation marketplace connecting travelers with exceptional stays worldwide.
          </p>
        </div>
        <div>
          <h4 className="font-semibold mb-6 text-sm uppercase tracking-wider text-gray-400">Explore</h4>
          <ul className="space-y-3 text-sm text-gray-300">
            <li><Link to="/explore" className="hover:text-sapphire-400 transition-colors">All Stays</Link></li>
            <li><Link to="/about" className="hover:text-sapphire-400 transition-colors">About Us</Link></li>
            <li><Link to="/contact" className="hover:text-sapphire-400 transition-colors">Contact</Link></li>
            <li><Link to="/faq" className="hover:text-sapphire-400 transition-colors">Help & FAQ</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-semibold mb-6 text-sm uppercase tracking-wider text-gray-400">For Hosts</h4>
          <ul className="space-y-3 text-sm text-gray-300">
            <li><Link to="/host" className="hover:text-sapphire-400 transition-colors">Host Dashboard</Link></li>
            <li><Link to="/profile" className="hover:text-sapphire-400 transition-colors">List Your Property</Link></li>
            <li><a href="#" className="hover:text-sapphire-400 transition-colors">Hosting Standards</a></li>
          </ul>
        </div>
        <div>
          <h4 className="font-semibold mb-6 text-sm uppercase tracking-wider text-gray-400">Legal</h4>
          <ul className="space-y-3 text-sm text-gray-300">
            <li><a href="#" className="hover:text-sapphire-400 transition-colors">Privacy Policy</a></li>
            <li><a href="#" className="hover:text-sapphire-400 transition-colors">Terms & Conditions</a></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-sapphire-800 pt-8 flex flex-col md:flex-row justify-between items-center gap-6">
        <p className="text-gray-400 text-sm">
          &copy; {new Date().getFullYear()} SapphireIQ Stays. All rights reserved.
        </p>
        <div className="flex gap-4">
          <a href="#" className="text-gray-400 hover:text-sapphire-400 transition-colors">
            <span className="sr-only">Twitter</span>
          </a>
          <a href="#" className="text-gray-400 hover:text-sapphire-400 transition-colors">
            <span className="sr-only">Instagram</span>
          </a>
          <a href="#" className="text-gray-400 hover:text-sapphire-400 transition-colors">
            <span className="sr-only">Facebook</span>
          </a>
        </div>
      </div>
    </div>
  </footer>
);