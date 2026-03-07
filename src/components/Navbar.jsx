import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { Menu, X, LogOut, User } from 'lucide-react';
import logo from '/images/Final_SuppSync_Logo.webp';

export default function Navbar() {
  const [session, setSession] = useState(null);
  const [isOpen, setIsOpen] = useState(false); // State for mobile menu
  const location = useLocation();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsOpen(false); 
  };

  // Close menu when route changes
  useEffect(() => {
    setIsOpen(false);
  }, [location]);

  const displayName = session?.user?.email;

  return (
    <nav className="border-b border-gray-200 bg-white/95 backdrop-blur-md sticky top-0 z-50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">

          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group overflow-hidden h-12 md:h-14">
            <img src={logo} alt="SuppSync" className="h-44 md:h-40 w-auto object-cover" />
          </Link>

          {/* DESKTOP Menu */}
          <div className="hidden md:flex items-center gap-6">
            <Link to="/" className="text-md font-medium text-brand-navy hover:text-brand-green transition">Home</Link>
            <Link to="/checker" className="text-md font-medium text-brand-navy hover:text-brand-green transition">Checker</Link>

            {session && (
              <>
                <Link to="/history" className="text-md font-medium text-brand-navy hover:text-brand-green transition">History</Link>
                <Link to="/medications" className="text-md font-medium text-brand-navy hover:text-brand-green transition">Medications</Link>
              </>
            )}

            <div className="pl-6 ml-6 border-l border-gray-200 flex items-center gap-4">
              {session ? (
                <>
                  <div className="text-right">
                    <p className="text-xs text-gray-500">Welcome,</p>
                    <p className="text-sm font-bold text-brand-green capitalize">{displayName}</p>
                  </div>
                  <button
                    onClick={handleLogout}
                    title="Sign Out"
                    className="p-2 text-brand-navy hover:text-brand-green hover:bg-gray-100 rounded-lg transition"
                  >
                    <LogOut size={20} />
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-brand-green hover:bg-brand-navy rounded-lg transition"
                >
                  <User size={16} /> Sign In
                </Link>
              )}
            </div>
          </div>

          {/* MOBILE Menu Button */}
          <div className="md:hidden flex items-center">
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="text-brand-navy hover:text-brand-green focus:outline-none p-2"
            >
              {isOpen ? <X size={28} /> : <Menu size={28} />}
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE DROP-DOWN MENU */}
      {isOpen && (
        <div className="md:hidden bg-white border-b border-gray-200 animate-fade-in-down">
          <div className="px-4 pt-2 pb-6 space-y-2 flex flex-col">
            <Link to="/" className="block px-3 py-3 rounded-md text-base font-medium text-brand-navy hover:text-brand-green hover:bg-gray-50">Home</Link>
            <Link to="/checker" className="block px-3 py-3 rounded-md text-base font-medium text-brand-navy hover:text-brand-green hover:bg-gray-50">Checker</Link>

            {session && (
              <>
                <Link to="/history" className="block px-3 py-3 rounded-md text-base font-medium text-brand-navy hover:text-brand-green hover:bg-gray-50">History</Link>
                <Link to="/medications" className="block px-3 py-3 rounded-md text-base font-medium text-brand-navy hover:text-brand-green hover:bg-gray-50">Medications</Link>
              </>
            )}

            <div className="pt-4 border-t border-gray-200 mt-2">
              {session ? (
                <div className="px-3">
                  <div className="flex items-center justify-between mb-4">
                     <div>
                        <p className="text-xs text-gray-500">Signed in as</p>
                        <p className="text-sm font-bold text-brand-green capitalize truncate max-w-[200px]">{displayName}</p>
                     </div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 text-base font-bold text-brand-navy bg-gray-100 hover:bg-gray-200 border border-gray-300 rounded-lg transition"
                  >
                    <LogOut size={18} /> Sign Out
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 text-base font-bold text-white bg-brand-green hover:bg-brand-navy rounded-lg transition"
                >
                  <User size={18} /> Sign In
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}