import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { Shield, Zap, FileText, CheckCircle, ArrowRight, Sparkles } from 'lucide-react';

export default function Landing() {
  const [session, setSession] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      {/* Hero Section */}
      <div className="max-w-7xl mx-auto px-4 py-16 md:py-24">
        <div className="text-center max-w-4xl mx-auto">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-brand-green/10 border border-brand-green/20 rounded-full mb-8">
            <Sparkles className="w-4 h-4 text-brand-green" />
            <span className="text-sm font-medium text-brand-navy">AI-Powered Supplement Safety</span>
          </div>

          {/* Heading */}
          <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold text-brand-navy mb-6 leading-tight">
            Stay Safe with Your{' '}
            <span className="text-brand-green">
              Supplements
            </span>
          </h1>

          {/* Subheading */}
          <p className="text-lg md:text-xl text-gray-600 mb-10 max-w-2xl mx-auto leading-relaxed">
            Instantly check if your supplements interact with your medications. Upload a photo, get real-time analysis from FDA databases and AI.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link
              to="/checker"
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-4 bg-brand-green hover:bg-brand-navy text-white font-bold rounded-xl transition shadow-lg shadow-brand-green/20 hover:shadow-brand-navy/40 text-lg"
            >
              <Zap className="w-5 h-5" />
              Start Checking Now
              <ArrowRight className="w-5 h-5" />
            </Link>
            {!session && (
              <Link
                to="/login"
                className="w-full sm:w-auto px-8 py-4 bg-brand-navy hover:bg-brand-navy-light text-white font-bold rounded-xl transition border border-brand-navy text-lg"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>

        {/* Features Grid */}
        <div className="grid md:grid-cols-3 gap-6 mt-20 max-w-5xl mx-auto">
          {/* Feature 1 */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 hover:border-brand-green/50 transition group">
            <div className="w-12 h-12 bg-brand-green/10 rounded-xl flex items-center justify-center mb-4 group-hover:bg-brand-green/20 transition">
              <FileText className="w-6 h-6 text-brand-green" />
            </div>
            <h3 className="text-xl font-bold text-brand-navy mb-3">AI Label Scanner</h3>
            <p className="text-gray-600 leading-relaxed">
              Take a photo of any supplement label and our AI instantly extracts the active ingredients.
            </p>
          </div>

          {/* Feature 2 */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 hover:border-brand-green/50 transition group">
            <div className="w-12 h-12 bg-brand-green/10 rounded-xl flex items-center justify-center mb-4 group-hover:bg-brand-green/20 transition">
              <Shield className="w-6 h-6 text-brand-green" />
            </div>
            <h3 className="text-xl font-bold text-brand-navy mb-3">FDA Database Check</h3>
            <p className="text-gray-600 leading-relaxed">
              Cross-reference against official FDA drug labels and medical databases for accurate results.
            </p>
          </div>

          {/* Feature 3 */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 hover:border-brand-green/50 transition group">
            <div className="w-12 h-12 bg-brand-green/10 rounded-xl flex items-center justify-center mb-4 group-hover:bg-brand-green/20 transition">
              <CheckCircle className="w-6 h-6 text-brand-green" />
            </div>
            <h3 className="text-xl font-bold text-brand-navy mb-3">Instant Results</h3>
            <p className="text-gray-600 leading-relaxed">
              Get detailed interaction warnings categorized by severity with clear recommendations.
            </p>
          </div>
        </div>

        {/* How It Works */}
        <div className="mt-24 max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-bold text-brand-navy text-center mb-12">
            How It Works
          </h2>
          <div className="space-y-6">
            <div className="flex gap-4 items-start">
              <div className="w-10 h-10 rounded-full bg-brand-green flex items-center justify-center text-white font-bold shrink-0">
                1
              </div>
              <div>
                <h3 className="text-xl font-bold text-brand-navy mb-2">Add Your Medications</h3>
                <p className="text-gray-600">
                  Create an account and add the medications you're currently taking, or use our demo data to try it out.
                </p>
              </div>
            </div>

            <div className="flex gap-4 items-start">
              <div className="w-10 h-10 rounded-full bg-brand-green flex items-center justify-center text-white font-bold shrink-0">
                2
              </div>
              <div>
                <h3 className="text-xl font-bold text-brand-navy mb-2">Upload Supplement Photo</h3>
                <p className="text-gray-600">
                  Take a clear photo of your supplement's ingredient label and upload it to our checker.
                </p>
              </div>
            </div>

            <div className="flex gap-4 items-start">
              <div className="w-10 h-10 rounded-full bg-brand-green flex items-center justify-center text-white font-bold shrink-0">
                3
              </div>
              <div>
                <h3 className="text-xl font-bold text-brand-navy mb-2">Get Instant Analysis</h3>
                <p className="text-gray-600">
                  Receive detailed interaction warnings with severity levels, FDA data, and clear recommendations.
                </p>
              </div>
            </div>
          </div>

          {/* Final CTA */}
          <div className="mt-12 text-center">
            <Link
              to="/checker"
              className="inline-flex items-center justify-center gap-2 px-10 py-4 bg-brand-green hover:bg-brand-navy text-white font-bold rounded-xl transition shadow-xl shadow-brand-green/30 text-lg"
            >
              <Zap className="w-5 h-5" />
              Get Started Now
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
