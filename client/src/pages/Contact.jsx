import { useState } from 'react';
import { Mail, Phone, MapPin, Clock, ArrowRight } from 'lucide-react';
import api from '../lib/api';
import toast from 'react-hot-toast';

export const Contact = () => {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/contact', form);
      toast.success('Message sent! We will get back to you soon.');
      setForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send message');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen pt-20 bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid lg:grid-cols-2 gap-12">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-4">Contact us</h1>
            <p className="text-gray-600 mb-6">Have a question? We're here to help.</p>
            <div className="space-y-6">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-full bg-sapphire-100 flex items-center justify-center text-sapphire-600"><Mail size={20} /></div>
                <div><p className="font-medium text-gray-900">Email</p><p className="text-gray-600 text-sm">hello@sapphireiqstays.com</p></div>
              </div>
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-full bg-sapphire-100 flex items-center justify-center text-sapphire-600"><Phone size={20} /></div>
                <div><p className="font-medium text-gray-900">Phone</p><p className="text-gray-600 text-sm">+1 (555) 010-2030</p></div>
              </div>
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-full bg-sapphire-100 flex items-center justify-center text-sapphire-600"><MapPin size={20} /></div>
                <div><p className="font-medium text-gray-900">Office</p><p className="text-gray-600 text-sm">SapphireIQ Stays HQ, Travel District</p></div>
              </div>
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-full bg-sapphire-100 flex items-center justify-center text-sapphire-600"><Clock size={20} /></div>
                <div><p className="font-medium text-gray-900">Hours</p><p className="text-gray-600 text-sm">Mon–Fri, 9am–6pm EST</p></div>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
            <form onSubmit={handleSubmit} className="space-y-5">
              <h3 className="font-bold text-gray-900 mb-2">Send a message</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Name</label>
                  <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700">Email</label>
                  <input className="input-field" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Subject</label>
                <input className="input-field" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Message</label>
                <textarea className="input-field" rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-auto">
                {loading ? 'Sending...' : (<><span>Send message</span><ArrowRight size={18} /></>)}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};