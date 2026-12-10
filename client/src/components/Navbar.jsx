import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Logo } from './Logo';
import { Menu, X, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CurrencySelector } from './CurrencySelector';

export const Navbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isAuthPage = ['/login', '/register'].includes(location.pathname);

  useEffect(() => {
    const updateScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', updateScroll, { passive: true });
    updateScroll();
    return () => window.removeEventListener('scroll', updateScroll);
  }, []);

  return (
    <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${scrolled ? 'bg-white/90 backdrop-blur-md shadow-sm' : 'bg-transparent'}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          <div className="flex items-center gap-4">
            <Logo className="mr-4" />
            {!isAuthPage && (
              <div className="hidden md:flex items-center gap-8 text-sm font-medium">
                <Link to="/explore" className="text-gray-700 hover:text-sapphire-600 transition-colors">
                  Explore
                </Link>
                <Link to="/about" className="text-gray-700 hover:text-sapphire-600 transition-colors">
                  About
                </Link>
                <Link to="/contact" className="text-gray-700 hover:text-sapphire-600 transition-colors">
                  Contact
                </Link>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:block">
              <CurrencySelector />
            </div>
            <div className="hidden md:flex items-center gap-4">
            {!user ? (
              <div className="flex gap-3">
                <button onClick={() => navigate('/login')} className="btn-ghost">
                  Sign in
                </button>
                <button onClick={() => navigate('/register')} className="btn-outline">
                  Join
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 relative">
                <button onClick={() => navigate(user.role === 'admin' ? '/admin' : user.role === 'host' ? '/host' : '/profile')} className="flex items-center gap-2 btn-ghost">
                  <div className="w-8 h-8 rounded-full bg-sapphire-100 flex items-center justify-center text-sapphire-600 font-bold text-sm overflow-hidden">
                    {user.name ? user.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <span className="hidden sm:block">{user.name}</span>
                </button>
                <button onClick={() => logout()} className="text-gray-400 hover:text-red-500 transition-colors p-2 rounded-lg hover:bg-gray-100">
                  <User size={20} />
                </button>
              </div>
            )}
            </div>
            <button
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="p-2 text-gray-600 hover:text-sapphire-600 transition-colors rounded-lg hover:bg-gray-100 md:hidden"
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-white border-b border-gray-100">
          <div className="px-4 py-4 space-y-3">
            <CurrencySelector compact />
            <Link to="/" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-xl text-gray-700 hover:bg-sapphire-50 hover:text-sapphire-600">Home</Link>
            <Link to="/explore" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-xl text-gray-700 hover:bg-sapphire-50 hover:text-sapphire-600">Explore</Link>
            {user ? (
              <>
                <Link to={user.role === 'admin' ? '/admin' : user.role === 'host' ? '/host' : '/profile'} onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-xl text-gray-700 hover:bg-sapphire-50 hover:text-sapphire-600">Dashboard</Link>
                <button onClick={() => logout()} className="w-full text-left px-3 py-2 rounded-xl text-gray-700 hover:bg-sapphire-50 hover:text-sapphire-600">Sign out</button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-xl text-gray-700 hover:bg-sapphire-50 hover:text-sapphire-600">Sign in</Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="block px-3 py-2 rounded-xl text-gray-700 hover:bg-sapphire-50 hover:text-sapphire-600">Join</Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
};