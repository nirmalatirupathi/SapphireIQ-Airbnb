export const FAQ = () => {
  const faqs = [
    { q: 'How do I book a stay?', a: 'Search for a destination, select your dates and guests, then proceed to checkout. Payment is securely processed through Stripe.' },
    { q: 'Can I cancel my booking?', a: 'Yes. You can cancel from My Trips. Refund eligibility depends on the listing cancellation policy (flexible, moderate, or strict).' },
    { q: 'How do I become a host?', a: 'Register as a host or activate host mode from your profile, then create a listing from the Host Dashboard.' },
    { q: 'Are payments secure?', a: 'Yes. All payments are processed by Stripe, and we never store your card details on our servers.' },
    { q: 'How do I leave a review?', a: 'After a completed stay, you can rate and review the property from your trips page.' },
    { q: 'Who can I contact for support?', a: 'Email hello@sapphireiqstays.com or use the Contact page.' },
  ];

  return (
    <div className="min-h-screen pt-20 bg-white">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Help &amp; FAQ</h1>
        <div className="space-y-4">
          {faqs.map((f, i) => (
            <div key={i} className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
              <h3 className="font-semibold text-gray-900 mb-2">{f.q}</h3>
              <p className="text-gray-600 text-sm leading-relaxed">{f.a}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};