import React, { useEffect, useState, useRef, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { Pill, Plus, Trash2, Loader, Save, RefreshCw, Search, AlertCircle, CheckCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

const DEFAULT_MEDS_SEED = [
  { name: "Warfarin", dose: "5mg • Daily" },
  { name: "Lisinopril", dose: "10mg • Daily" },
  { name: "Metformin", dose: "500mg • Twice daily" },
  { name: "Atorvastatin", dose: "20mg • Daily" }
];

// Resolve a drug name to its generic ingredient(s) via RxNorm
async function resolveIngredients(drugName) {
  try {
    // Step 1: Get RxCUI for the drug name
    const rxcuiRes = await fetch(
      `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(drugName)}&search=1`
    );
    const rxcuiData = await rxcuiRes.json();
    const rxcui = rxcuiData?.idGroup?.rxnormId?.[0];
    if (!rxcui) return null;

    // Step 2: Get ingredient-level concepts (tty=IN)
    const relatedRes = await fetch(
      `https://rxnav.nlm.nih.gov/REST/rxcui/${rxcui}/related.json?tty=IN`
    );
    const relatedData = await relatedRes.json();
    const ingredients = relatedData?.relatedGroup?.conceptGroup
      ?.find(g => g.tty === 'IN')
      ?.conceptProperties
      ?.map(p => p.name.replace(/\b\w/g, c => c.toUpperCase())) || [];

    return ingredients.length > 0 ? ingredients : null;
  } catch (e) {
    return null;
  }
}

function MedicationAutocomplete({ value, onChange, onAddMultiple }) {
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [combination, setCombination] = useState(null); // { brand, ingredients[] }
  const debounceRef = useRef(null);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const fetchSuggestions = useCallback(async (term) => {
    if (term.length < 2) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }
    setIsSearching(true);
    try {
      const res = await fetch(
        `https://rxnav.nlm.nih.gov/REST/spellingsuggestions.json?name=${encodeURIComponent(term)}`
      );
      const data = await res.json();
      const list = data?.suggestionGroup?.suggestionList?.suggestion || [];
      setSuggestions(list.slice(0, 8));
      setShowDropdown(list.length > 0);
    } catch (e) {
      setSuggestions([]);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(val);
    setCombination(null);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchSuggestions(val), 300);
  };

  const handleSelect = async (name) => {
    const formatted = name.replace(/\b\w/g, c => c.toUpperCase());
    setSuggestions([]);
    setShowDropdown(false);
    setCombination(null);
    setIsResolving(true);

    const ingredients = await resolveIngredients(formatted);
    setIsResolving(false);

    if (!ingredients) {
      // Couldn't resolve — just use as typed
      onChange(formatted);
      return;
    }

    if (ingredients.length === 1 && ingredients[0].toLowerCase() !== formatted.toLowerCase()) {
      // Brand → single generic (e.g. Tylenol → Acetaminophen)
      onChange(ingredients[0]);
    } else if (ingredients.length > 1) {
      // Combination drug — show prompt
      onChange(formatted);
      setCombination({ brand: formatted, ingredients });
    } else {
      // Already generic or same name
      onChange(formatted);
    }
  };

  return (
    <div ref={wrapperRef} className="relative flex-1">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400 pointer-events-none" />
        <input
          type="text"
          placeholder="Drug Name (e.g. Tylenol, Lisinopril)"
          autoComplete="off"
          className="w-full bg-white border border-gray-200 rounded-lg pl-9 pr-4 py-2 text-brand-navy focus:border-brand-green focus:ring-2 focus:ring-brand-green/50 outline-none transition"
          value={value}
          onChange={handleChange}
          onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
        />
        {(isSearching || isResolving) && (
          <Loader className="absolute right-3 top-2.5 w-4 h-4 text-gray-400 animate-spin" />
        )}
      </div>

      {showDropdown && (
        <ul className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          {suggestions.map((name, i) => (
            <li
              key={i}
              onMouseDown={() => handleSelect(name)}
              className="px-4 py-2.5 text-sm text-brand-navy hover:bg-brand-green/10 cursor-pointer flex items-center gap-2 border-b border-gray-100 last:border-0"
            >
              <Pill className="w-3.5 h-3.5 text-brand-green shrink-0" />
              {name.replace(/\b\w/g, c => c.toUpperCase())}
            </li>
          ))}
        </ul>
      )}

      {/* Combination drug prompt */}
      {combination && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-amber-300 rounded-xl shadow-lg p-4">
          <div className="flex items-start gap-2 mb-3">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-gray-800">
                {combination.brand} is a combination drug
              </p>
              <p className="text-xs text-gray-500 mt-0.5">It contains multiple active ingredients:</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mb-3">
            {combination.ingredients.map((ing, i) => (
              <span key={i} className="px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-full text-xs font-medium text-amber-800">
                {ing}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onMouseDown={() => {
                onAddMultiple(combination.ingredients);
                setCombination(null);
                onChange('');
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-green text-white text-xs font-bold rounded-lg hover:opacity-90 transition"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              Add all separately
            </button>
            <button
              type="button"
              onMouseDown={() => setCombination(null)}
              className="px-3 py-1.5 bg-gray-100 text-gray-600 text-xs font-bold rounded-lg hover:bg-gray-200 transition"
            >
              Keep as "{combination.brand}"
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Medications() {
  const [meds, setMeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [newDose, setNewDose] = useState('');
  const [session, setSession] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchMeds();
      else setLoading(false);
    });
  }, []);

  const fetchMeds = async () => {
    const { data, error } = await supabase
      .from('medications')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) console.error(error);
    else setMeds(data);
    setLoading(false);
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newName) return;
    const { data, error } = await supabase
      .from('medications')
      .insert([{ user_id: session.user.id, name: newName, dose: newDose }])
      .select();
    if (!error) {
      setMeds([...meds, data[0]]);
      setNewName('');
      setNewDose('');
    }
  };

  // Add multiple medications at once (for combination drugs)
  const handleAddMultiple = async (names) => {
    const rows = names.map(name => ({ user_id: session.user.id, name, dose: '' }));
    const { data, error } = await supabase.from('medications').insert(rows).select();
    if (!error) setMeds(prev => [...prev, ...data]);
  };

  const handleDelete = async (id) => {
    const { error } = await supabase.from('medications').delete().eq('id', id);
    if (!error) setMeds(meds.filter(m => m.id !== id));
  };

  const handleRestoreDefaults = async () => {
    setLoading(true);
    const medsToInsert = DEFAULT_MEDS_SEED.map(med => ({
      user_id: session.user.id,
      name: med.name,
      dose: med.dose
    }));
    await supabase.from('medications').insert(medsToInsert);
    await fetchMeds();
  };

  if (!session) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-20 text-center">
        <h2 className="text-2xl font-bold text-brand-navy mb-4">Please Sign In</h2>
        <Link to="/login" className="bg-brand-green hover:bg-brand-navy text-white font-bold py-2 px-6 rounded-lg transition">Sign In</Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-12">
      <div className="flex items-center gap-3 mb-8">
        <div className="bg-brand-green/10 p-3 rounded-xl">
          <Pill className="w-8 h-8 text-brand-green" />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-brand-navy">My Medications</h1>
          <p className="text-gray-500">Manage the list of drugs checked during analysis.</p>
        </div>
      </div>

      {/* ADD FORM */}
      <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 mb-8 shadow-sm">
        <h3 className="text-brand-navy font-medium mb-4 flex items-center gap-2">
          <Plus className="w-4 h-4 text-brand-green" /> Add New Medication
        </h3>
        <form onSubmit={handleAdd} className="flex gap-4 flex-col sm:flex-row">
          <MedicationAutocomplete
            value={newName}
            onChange={setNewName}
            onAddMultiple={handleAddMultiple}
          />
          <input
            type="text"
            placeholder="Dose (Optional)"
            className="w-full sm:w-40 bg-white border border-gray-200 rounded-lg px-4 py-2 text-brand-navy focus:border-brand-green focus:ring-2 focus:ring-brand-green/50 outline-none transition"
            value={newDose}
            onChange={e => setNewDose(e.target.value)}
          />
          <button type="submit" className="bg-brand-green hover:bg-brand-navy text-white font-bold px-6 py-2 rounded-lg transition flex items-center justify-center gap-2 shadow-md">
            <Save className="w-4 h-4" /> Save
          </button>
        </form>
      </div>

      {/* LIST */}
      <div className="space-y-3">
        {loading ? (
          <div className="text-center py-8"><Loader className="animate-spin w-8 h-8 mx-auto text-brand-green" /></div>
        ) : meds.length === 0 ? (
          <div className="text-center py-12 border border-dashed border-gray-300 rounded-2xl bg-gray-50">
            <p className="text-gray-500 mb-4">You haven't added any medications yet.</p>
            <button
              onClick={handleRestoreDefaults}
              className="flex items-center gap-2 mx-auto bg-white hover:bg-gray-100 text-brand-green border border-brand-green/30 px-5 py-2 rounded-lg transition"
            >
              <RefreshCw className="w-4 h-4" /> Load Default List (Demo)
            </button>
          </div>
        ) : (
          meds.map((med) => (
            <div key={med.id} className="flex items-center justify-between bg-white border border-gray-200 p-4 rounded-xl group hover:border-brand-green/50 transition shadow-sm">
              <div>
                <div className="font-bold text-lg text-brand-navy">{med.name}</div>
                {med.dose && <div className="text-sm text-gray-500 font-mono">{med.dose}</div>}
              </div>
              <button
                onClick={() => handleDelete(med.id)}
                className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
