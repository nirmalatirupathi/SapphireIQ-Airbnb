export const About = () => (
  <div className="min-h-screen pt-20 bg-white">
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-gray-900 mb-6">About SapphireIQ Stays</h1>
      <p className="text-gray-600 text-lg leading-relaxed mb-6">
        SapphireIQ Stays is a premium accommodation marketplace designed to connect travelers with exceptional homes, villas, apartments, and getaways around the world.
      </p>
      <p className="text-gray-600 text-lg leading-relaxed mb-6">
        Our mission is to make booking a stay simple, secure, and inspiring. Whether you're planning a weekend retreat or a long-term stay, we offer verified listings, transparent pricing, and a seamless booking experience backed by Stripe payments.
      </p>
      <div className="bg-sapphire-50 p-8 rounded-2xl border border-sapphire-100 mt-10">
        <h2 className="text-xl font-bold text-sapphire-800 mb-4">Our values</h2>
        <ul className="space-y-3 text-gray-700 list-disc pl-6">
          <li>Quality: Every listing is reviewed and verified.</li>
          <li>Trust: Secure payments and transparent policies.</li>
          <li>Choice: Unique stays for every kind of traveler.</li>
          <li>Support: Dedicated help for guests and hosts.</li>
        </ul>
      </div>
    </div>
  </div>
);