import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Trash2, Calendar, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function History() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchHistory(session.user.id);
      else setLoading(false);
    });
  }, []);

  const fetchHistory = async (userId) => {
    try {
      const { data, error } = await supabase
        .from('history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setHistory(data);
    } catch (error) {
      console.error('Error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this history record?")) return;

    const { error } = await supabase.from('history').delete().eq('id', id);
    if (!error) {
      setHistory(history.filter(item => item.id !== id));
    }
  };

  if (!session) {
    return (
      <div className="text-center py-20">
        <h2 className="text-2xl font-bold text-brand-navy mb-4">Please Sign In</h2>
        <p className="text-gray-500">You need to be logged in to view your history.</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-12">
      <h1 className="text-3xl font-bold text-brand-navy mb-8">Interaction History</h1>

      {loading ? (
        <div className="text-gray-500">Loading history...</div>
      ) : history.length === 0 ? (
        <div className="bg-gray-50 rounded-2xl p-8 text-center border border-gray-200 shadow-sm">
          <p className="text-gray-500 mb-4">No history found.</p>
          <Link to="/checker" className="text-brand-green hover:text-brand-navy hover:underline font-medium">Check your first supplement</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {history.map((item) => (
            <div key={item.id} className="bg-white border border-gray-200 rounded-2xl p-6 hover:border-brand-green/50 transition shadow-sm">
              <div className="flex justify-between items-start">
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-xl font-bold text-brand-green">{item.supplement_name || "Unknown"}</h3>
                    <span className="text-xs text-gray-500 flex items-center gap-1 bg-gray-100 px-2 py-1 rounded border border-gray-200">
                      <Calendar size={12} />
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-gray-600 text-sm">{item.analysis_result}</p>
                </div>

                <button
                  onClick={() => handleDelete(item.id)}
                  className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                  title="Delete Record"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
