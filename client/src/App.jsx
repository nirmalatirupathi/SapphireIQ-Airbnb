import { Routes, Route, Navigate } from 'react-router-dom';
import { Navbar, Footer } from './components';
import { useAuth } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';

import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Explore } from './pages/Explore';
import { ListingDetail } from './pages/ListingDetail';
import { Profile } from './pages/Profile';
import { Wishlist } from './pages/Wishlist';
import { MyTrips } from './pages/MyTrips';
import { Checkout } from './pages/Checkout';
import { Confirmation } from './pages/Confirmation';
import { HostDashboard } from './pages/HostDashboard';
import { CreateListing } from './pages/CreateListing';
import { EditListing } from './pages/EditListing';
import { HostReservations } from './pages/HostReservations';
import { HostEarnings } from './pages/HostEarnings';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminUsers } from './pages/AdminUsers';
import { AdminListings } from './pages/AdminListings';
import { AdminBookings } from './pages/AdminBookings';
import { AdminPayments } from './pages/AdminPayments';
import { AdminReviews } from './pages/AdminReviews';
import { About } from './pages/About';
import { Contact } from './pages/Contact';
import { FAQ } from './pages/FAQ';
import { Privacy } from './pages/Privacy';
import { Terms } from './pages/Terms';
import { NotFound } from './pages/NotFound';

const ProtectedRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
};

export default function App() {
  return (
    <CurrencyProvider>
      <div className="app">
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/listing/:id" element={<ListingDetail />} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/wishlist" element={<ProtectedRoute><Wishlist /></ProtectedRoute>} />
          <Route path="/my-trips" element={<ProtectedRoute><MyTrips /></ProtectedRoute>} />
          <Route path="/checkout/:id" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
          <Route path="/booking-confirmation" element={<Confirmation />} />
          <Route path="/host" element={<ProtectedRoute roles={['host', 'admin']}><HostDashboard /></ProtectedRoute>} />
          <Route path="/host/create" element={<ProtectedRoute roles={['host', 'admin']}><CreateListing /></ProtectedRoute>} />
          <Route path="/host/edit/:id" element={<ProtectedRoute roles={['host', 'admin']}><EditListing /></ProtectedRoute>} />
          <Route path="/host/reservations" element={<ProtectedRoute roles={['host', 'admin']}><HostReservations /></ProtectedRoute>} />
          <Route path="/host/earnings" element={<ProtectedRoute roles={['host', 'admin']}><HostEarnings /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute roles={['admin']}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute roles={['admin']}><AdminUsers /></ProtectedRoute>} />
          <Route path="/admin/listings" element={<ProtectedRoute roles={['admin']}><AdminListings /></ProtectedRoute>} />
          <Route path="/admin/bookings" element={<ProtectedRoute roles={['admin']}><AdminBookings /></ProtectedRoute>} />
          <Route path="/admin/payments" element={<ProtectedRoute roles={['admin']}><AdminPayments /></ProtectedRoute>} />
          <Route path="/admin/reviews" element={<ProtectedRoute roles={['admin']}><AdminReviews /></ProtectedRoute>} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <Footer />
      </div>
    </CurrencyProvider>
  );
}