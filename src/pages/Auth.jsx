import React, { useState } from 'react';
import { supabase } from '../supabaseClient';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, User, Loader } from 'lucide-react';

export default function Auth() {
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const navigate = useNavigate();

  const handleAuth = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isRegistering) {
        // --- REGISTER ---
        const { data, error } = await supabase.auth.signUp({
          email: email,
          password: password,
        });
        if (error) throw error;

        if (data.user && !data.session) {
          alert("Check your email to confirm your account, then sign in.");
          setIsRegistering(false);
        } else if (data.user) {
          navigate('/');
        }
      } else {
        // --- LOGIN ---
        const { error } = await supabase.auth.signInWithPassword({
          email: email,
          password: password,
        });
        if (error) throw error;
        navigate('/');
      }
    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] px-6">
      <div className="w-full max-w-md bg-gray-50 border border-gray-200 rounded-2xl p-8 shadow-lg">
        <div className="flex justify-center mb-6">
          <div className="bg-brand-green/10 p-3 rounded-xl border border-brand-green/20">
            <Shield className="w-8 h-8 text-brand-green" />
          </div>
        </div>

        <h2 className="text-2xl font-bold text-brand-navy text-center mb-2">
          {isRegistering ? "Create an Account" : "Welcome Back"}
        </h2>
        <p className="text-gray-500 text-center mb-8 text-sm">
          {isRegistering ? "Create an account to save your medications" : "Sign in to access your profile"}
        </p>

        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wider">Email</label>
            <div className="relative">
              <User className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <input
                type="email"
                required
                className="w-full bg-white border border-gray-200 rounded-lg py-2.5 pl-10 pr-4 text-brand-navy focus:ring-2 focus:ring-brand-green/50 focus:border-brand-green outline-none transition"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1 uppercase tracking-wider">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <input
                type="password"
                required
                className="w-full bg-white border border-gray-200 rounded-lg py-2.5 pl-10 pr-4 text-brand-navy focus:ring-2 focus:ring-brand-green/50 focus:border-brand-green outline-none transition"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <button
            disabled={loading}
            className="w-full bg-brand-green hover:bg-brand-navy text-white font-bold py-3 rounded-xl transition flex justify-center items-center gap-2 mt-2 disabled:opacity-50 shadow-md"
          >
            {loading ? <Loader className="animate-spin w-5 h-5" /> : (isRegistering ? "Create Account" : "Sign In")}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-gray-200 text-center">
          <p className="text-gray-500 text-sm">
            {isRegistering ? "Already have an account?" : "Don't have an account?"}
            <button
              onClick={() => setIsRegistering(!isRegistering)}
              className="ml-2 text-brand-green hover:text-brand-navy font-medium hover:underline"
            >
              {isRegistering ? "Sign In" : "Register"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
