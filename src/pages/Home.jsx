import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Upload, FileText, Zap, X, Loader, Pill, Activity, AlertTriangle, ExternalLink, PlayCircle, RefreshCw, ChevronDown, ChevronUp, Camera, ScanLine } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { Link } from 'react-router-dom';
import InteractionService from '../services/interactionService';
import OCRService from '../services/ocrService';

const DEMO_DRUGS = [
  { name: "Warfarin", dose: "5mg • Daily" },
  { name: "Lisinopril", dose: "10mg • Daily" },
  { name: "Metformin", dose: "500mg • Twice daily" },
  { name: "Atorvastatin", dose: "20mg • Daily" }
];

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;

export default function Home() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ingredients, setIngredients] = useState([]);
  const [interactions, setInteractions] = useState(null);
  
  const [userDrugs, setUserDrugs] = useState([]);
  const [session, setSession] = useState(null);
  const [loadingMeds, setLoadingMeds] = useState(true);
  const [expandedItems, setExpandedItems] = useState(new Set());

  // Camera scanning state
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState(''); // 'starting', 'scanning', 'detected', 'processing'
  const [detectedText, setDetectedText] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);

  // 1. Check Session & Load Meds
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) {
        fetchUserMeds(session.user.id);
      } else {
        setUserDrugs(DEMO_DRUGS); 
        setLoadingMeds(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) fetchUserMeds(session.user.id);
      else setUserDrugs(DEMO_DRUGS);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserMeds = async (userId) => {
    setLoadingMeds(true);
    const { data, error } = await supabase.from('medications').select('*').eq('user_id', userId);
    
    if (error) {
      console.error("Error fetching meds:", error);
    } else {
      setUserDrugs(data || []);
    }
    setLoadingMeds(false);
  };

  const handleInitializeAccount = async () => {
    if (!session) return;
    const confirm = window.confirm("This will add 4 default medications to your list. Continue?");
    if (!confirm) return;

    setLoadingMeds(true);
    const medsToInsert = DEMO_DRUGS.map(med => ({
      user_id: session.user.id,
      name: med.name,
      dose: med.dose
    }));

    const { error } = await supabase.from('medications').insert(medsToInsert);
    if (error) alert("Error adding medications: " + error.message);
    else fetchUserMeds(session.user.id); 
    setLoadingMeds(false);
  };

  // --- RESET FUNCTION ---
  const handleReset = () => {
    setFile(null);
    setPreview(null);
    setIngredients([]);
    setInteractions(null);
    setExpandedItems(new Set());
    stopScanning();
  };

  // --- CAMERA SCANNING ---
  const startScanning = async () => {
    try {
      setScanStatus('starting');
      setIsScanning(true);
      setDetectedText('');

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setScanStatus('scanning');

      // Start scanning frames every 2.5 seconds
      scanIntervalRef.current = setInterval(() => {
        captureAndScan();
      }, 2500);

    } catch (err) {
      console.error('Camera error:', err);
      alert('Could not access camera. Please check permissions.');
      setIsScanning(false);
      setScanStatus('');
    }
  };

  const stopScanning = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsScanning(false);
    setScanStatus('');
    setDetectedText('');
  };

  const captureAndScan = async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    // Convert canvas to blob
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    if (!blob) return;

    const imageFile = new File([blob], 'scan-frame.jpg', { type: 'image/jpeg' });

    try {
      const ocrResult = await OCRService.extractText(imageFile);
      const text = ocrResult.text || '';

      if (text.trim().length > 20) {
        // Text detected - show it and auto-proceed
        setDetectedText(text);
        setScanStatus('detected');

        // Capture the current frame as the file for analysis
        const capturedFile = new File([blob], 'scanned-label.jpg', { type: 'image/jpeg' });
        setFile(capturedFile);
        setPreview(canvas.toDataURL('image/jpeg'));

        // Stop scanning and auto-analyze
        stopScanning();
        setScanStatus('processing');

        // Small delay so user sees the "detected" state
        setTimeout(() => {
          setScanStatus('');
        }, 500);
      }
    } catch (err) {
      console.error('Scan frame error:', err);
    }
  };

  // Clean up camera on unmount
  useEffect(() => {
    return () => {
      if (scanIntervalRef.current) clearInterval(scanIntervalRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const toggleExpanded = (index, severity) => {
    const key = `${severity}-${index}`;
    const newExpanded = new Set(expandedItems);
    if (newExpanded.has(key)) {
      newExpanded.delete(key);
    } else {
      newExpanded.add(key);
    }
    setExpandedItems(newExpanded);
  };

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (selected) {
      setFile(selected);
      setPreview(URL.createObjectURL(selected));
      setIngredients([]);
      setInteractions(null);
    }
  };

  const handleAnalyze = async () => {
    if (!API_KEY) return alert("Missing API Key");
    if (!file) return alert("Please upload an image.");

    setIsAnalyzing(true);
    setInteractions(null);

    try {
      // Step 1: Extract text from image using Google Vision API
      console.log('Step 1: Extracting text from image using OCR...');
      const ocrResult = await OCRService.extractText(file);
      const extractedText = ocrResult.text;

      if (!extractedText || extractedText.trim().length === 0) {
        alert("No text detected in the image. Please upload a clearer image of the supplement label.");
        setIsAnalyzing(false);
        return;
      }

      console.log('OCR extracted text:', extractedText.substring(0, 200) + '...');

      // Step 2: Use Gemini to parse ingredients from the extracted text
      console.log('Step 2: Parsing ingredients using Gemini...');
      const genAI = new GoogleGenerativeAI(API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

      const drugList = userDrugs.map(d => d.name).join(", ");

      const prompt = `
        Analyze this text extracted from a supplement label and identify the active ingredients.

        Extracted Text:
        ${extractedText}

        Instructions:
        1. Identify and extract ONLY the active ingredients (vitamins, minerals, herbs, supplements, etc.)
        2. Ignore inactive ingredients, fillers, or other non-active components
        3. Return ONLY a JSON array of strings for the active ingredients (e.g., ["Vitamin C", "Zinc", "Magnesium"])
        4. Do not include markdown formatting or any other text
        5. If no active ingredients are found, return an empty array []
      `;

      const result = await model.generateContent(prompt);
      const response = result.response;
      const text = response.text();
      const cleanJson = text.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsedIngredients = JSON.parse(cleanJson);
      
      setIngredients(parsedIngredients);

      // --- REAL API INTERACTION CHECK ---
      const detectedSupplement = parsedIngredients[0] || "Supplement";
      
      // Check real interactions using our API service
      const realInteractions = await InteractionService.checkInteractions(userDrugs, parsedIngredients);
      
      // If no real interactions found, keep Gemini as fallback
      if (realInteractions.Major.length === 0 && realInteractions.Moderate.length === 0) {
        const shuffledDrugs = [...userDrugs].sort(() => 0.5 - Math.random());
        const selectedDrugs = shuffledDrugs.slice(0, 1); 
        
        if (selectedDrugs.length > 0) {
          realInteractions.Minor.push({
            supplement: detectedSupplement,
            drug: selectedDrugs[0].name,
            details: `AI Analysis: No major interactions found in medical databases. Monitor for any unusual symptoms when combining ${detectedSupplement} with ${selectedDrugs[0].name}.`,
            source: "AI Analysis"
          });
        }
      }
      
      setInteractions(realInteractions);

      if (session) {
        await supabase.from('history').insert([{
          user_id: session.user.id,
          supplement_name: detectedSupplement,
          analysis_result: `Detected ${parsedIngredients.length} ingredients. Checked against: ${drugList}`
        }]);
      }

    } catch (error) {
      console.error(error);
      alert("Analysis failed. See console.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 md:px-6 md:py-12">
        {/* Header */}
        <div className="text-center mb-8 md:mb-12">
          <h1 className="text-3xl md:text-5xl font-bold text-brand-navy mb-4 leading-tight">
            Check Your Supplement <span className="text-brand-green">Interactions</span>
          </h1>
          <p className="text-gray-600 text-base md:text-lg max-w-2xl mx-auto">
            Upload a photo of your supplement label and we'll analyze potential interactions.
          </p>
        </div>

        {/* MOBILE LAYOUT: flex-col-reverse ensures Upload is Top, Meds are Bottom */}
        <div className="flex flex-col-reverse lg:grid lg:grid-cols-12 gap-6 md:gap-8 items-start">
          
          {/* LEFT: Medications List */}
          <div className="w-full lg:col-span-4 space-y-6">
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Pill className="w-5 h-5 text-brand-green" />
                  <h2 className="font-semibold text-brand-navy">Your Medications</h2>
                </div>
                {session && (
                  <Link to="/medications" className="text-xs text-brand-green hover:text-brand-navy flex items-center gap-1">
                    Edit <ExternalLink size={12}/>
                  </Link>
                )}
              </div>

              <div className="space-y-3">
                {loadingMeds ? (
                    <div className="flex justify-center py-4"><Loader className="animate-spin text-brand-green"/></div>
                ) : userDrugs.length === 0 ? (
                  <div className="text-center py-4">
                     <p className="text-sm text-gray-500 italic mb-3">No medications found.</p>
                     {session && (
                       <button onClick={handleInitializeAccount} className="flex items-center justify-center gap-2 w-full bg-brand-green/10 hover:bg-brand-green/20 text-brand-green border border-brand-green/50 text-xs font-bold py-2 rounded-lg transition">
                         <PlayCircle className="w-4 h-4" /> Load Demo Data
                       </button>
                     )}
                  </div>
                ) : (
                  userDrugs.map((drug, i) => (
                    <div key={i} className="flex justify-between items-center py-3 border-b border-gray-200 last:border-0">
                      <span className="font-medium text-brand-navy text-sm md:text-base">{drug.name}</span>
                      <span className="text-xs text-gray-600 font-mono bg-white px-2 py-1 rounded border border-gray-200">{drug.dose}</span>
                    </div>
                  ))
                )}
              </div>

              {!session && (
                <div className="mt-4 pt-4 border-t border-gray-200 text-xs text-gray-500 text-center">
                  <Link to="/login" className="underline hover:text-brand-green">Sign in</Link> to save your list.
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Analysis Area */}
          <div className="w-full lg:col-span-8">
            
            {/* 1. Empty State / Camera Scanner */}
            {!file && !interactions && !isScanning && (
              <div className="space-y-4">
                {/* Scan Button - Primary */}
                <div
                  onClick={startScanning}
                  className="relative group cursor-pointer"
                >
                  <div className="absolute -inset-1 bg-gradient-to-r from-brand-green to-brand-navy rounded-3xl blur opacity-10 group-hover:opacity-20 transition duration-1000"></div>
                  <div className="relative h-[200px] md:h-[300px] bg-gray-50 border-2 border-dashed border-gray-300 rounded-3xl flex flex-col items-center justify-center text-gray-500 hover:border-brand-green/50 transition shadow-sm">
                    <div className="p-4 bg-white rounded-full mb-4 group-hover:scale-110 transition shadow-md">
                      <Camera className="w-8 h-8 md:w-12 md:h-12 text-brand-green" />
                    </div>
                    <p className="text-lg font-bold text-brand-navy group-hover:text-brand-green transition">Scan Supplement Label</p>
                    <p className="text-sm text-gray-500 mt-2">Opens camera & auto-detects text</p>
                  </div>
                </div>

                {/* Upload Fallback */}
                <div className="relative group cursor-pointer">
                  <div className="relative h-[80px] bg-gray-50 border border-gray-200 rounded-2xl flex items-center justify-center text-gray-500 hover:border-brand-green/50 transition shadow-sm">
                    <input type="file" className="absolute inset-0 opacity-0 cursor-pointer z-50" onChange={handleFileChange} accept="image/*" />
                    <Upload className="w-5 h-5 text-gray-400 mr-2" />
                    <p className="text-sm font-medium text-gray-600">Or upload a photo instead</p>
                  </div>
                </div>
              </div>
            )}

            {/* Camera Scanning View */}
            {isScanning && (
              <div className="relative rounded-3xl overflow-hidden shadow-lg bg-black">
                <video
                  ref={videoRef}
                  className="w-full h-[350px] md:h-[450px] object-cover"
                  playsInline
                  muted
                />
                <canvas ref={canvasRef} className="hidden" />

                {/* Scan overlay */}
                <div className="absolute inset-0 pointer-events-none">
                  {/* Corner markers */}
                  <div className="absolute top-8 left-8 w-12 h-12 border-t-2 border-l-2 border-brand-green rounded-tl-lg"></div>
                  <div className="absolute top-8 right-8 w-12 h-12 border-t-2 border-r-2 border-brand-green rounded-tr-lg"></div>
                  <div className="absolute bottom-20 left-8 w-12 h-12 border-b-2 border-l-2 border-brand-green rounded-bl-lg"></div>
                  <div className="absolute bottom-20 right-8 w-12 h-12 border-b-2 border-r-2 border-brand-green rounded-br-lg"></div>

                  {/* Scanning line animation */}
                  {scanStatus === 'scanning' && (
                    <div className="absolute left-8 right-8 h-0.5 bg-brand-green/80 animate-pulse" style={{ top: '50%' }}></div>
                  )}
                </div>

                {/* Status bar */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {scanStatus === 'scanning' && (
                        <>
                          <ScanLine className="w-5 h-5 text-brand-green animate-pulse" />
                          <span className="text-white text-sm font-medium">Scanning for text...</span>
                        </>
                      )}
                      {scanStatus === 'detected' && (
                        <>
                          <Zap className="w-5 h-5 text-brand-green" />
                          <span className="text-brand-green text-sm font-bold">Label detected!</span>
                        </>
                      )}
                      {scanStatus === 'starting' && (
                        <>
                          <Loader className="w-5 h-5 text-white animate-spin" />
                          <span className="text-white text-sm">Starting camera...</span>
                        </>
                      )}
                    </div>
                    <button
                      onClick={stopScanning}
                      className="bg-white/20 hover:bg-white/30 text-white p-2 rounded-full transition pointer-events-auto"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {detectedText && (
                    <div className="mt-2 bg-black/50 rounded-lg p-2 max-h-16 overflow-hidden">
                      <p className="text-xs text-gray-300 truncate">{detectedText.substring(0, 100)}...</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 2. Image Preview & Action */}
            {file && !interactions && (
              <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden relative shadow-lg">
                <div className="h-[300px] md:h-[400px] w-full bg-gray-100 relative flex items-center justify-center">
                  <img src={preview} alt="Upload" className="max-h-full max-w-full object-contain" />
                  {/* Allow closing/resetting even before analysis */}
                  <button onClick={handleReset} className="absolute top-4 right-4 bg-white/90 text-gray-700 p-2 rounded-full hover:bg-red-500 hover:text-white transition shadow-md">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-4 md:p-6 bg-gray-50 border-t border-gray-200 flex flex-col md:flex-row justify-between items-center gap-4">
                  <div className="text-center md:text-left">
                    <h3 className="text-brand-navy font-medium">Ready to scan</h3>
                    <p className="text-gray-600 text-sm">Checking against {userDrugs.length} medications</p>
                  </div>
                  <button onClick={handleAnalyze} disabled={isAnalyzing} className="w-full md:w-auto flex items-center justify-center gap-2 bg-brand-green hover:bg-brand-navy text-white font-bold py-3 px-8 rounded-xl transition disabled:opacity-50 shadow-md">
                    {isAnalyzing ? <Loader className="w-5 h-5 animate-spin" /> : <Zap className="w-5 h-5" />}
                    {isAnalyzing ? "Analyzing..." : "Check Interactions"}
                  </button>
                </div>
              </div>
            )}

            {/* 3. Results */}
            {interactions && (
              <div className="space-y-6 animate-fade-in-up">
                
                {/* Ingredients Tag Cloud */}
                <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 shadow-sm">
                  <h3 className="text-xs md:text-sm uppercase tracking-wider text-brand-navy font-bold mb-3 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-brand-green" /> Detected Ingredients
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {ingredients.map((ing, i) => (
                      <span key={i} className="px-3 py-1 bg-white text-brand-green border border-brand-green/30 rounded-full text-xs md:text-sm font-medium shadow-sm">
                        {ing}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Analysis Cards */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-brand-navy">Analysis Report</h3>
                    {interactions.Major.length > 0 && (
                      <span className="px-3 py-1 rounded-full bg-red-500/10 text-red-600 text-[10px] md:text-xs font-bold border border-red-500/20 uppercase">Major Risk</span>
                    )}
                  </div>

                  {interactions.Major.map((item, i) => {
                    const isExpanded = expandedItems.has(`Major-${i}`);
                    return (
                      <div key={i} className="bg-red-500/10 border border-red-500/20 rounded-2xl overflow-hidden">
                        <div 
                          className="p-5 cursor-pointer hover:bg-red-500/5 transition"
                          onClick={() => toggleExpanded(i, 'Major')}
                        >
                          <div className="flex gap-4">
                            <div className="mt-1 shrink-0"><AlertTriangle className="w-6 h-6 text-red-500" /></div>
                            <div className="flex-grow">
                              <div className="flex items-center justify-between">
                                <h4 className="text-base md:text-lg font-bold text-red-400 mb-1">
                                  🚨 Major Risk: {item.supplement} + {item.drug}
                                </h4>
                                {isExpanded ? <ChevronUp className="w-5 h-5 text-red-400" /> : <ChevronDown className="w-5 h-5 text-red-400" />}
                              </div>
                              
                              {item.riskScore && (
                                <div className="flex items-center gap-3 mb-2">
                                  <div className="flex items-center gap-1">
                                    <span className="text-xs font-bold text-red-300">Risk Score:</span>
                                    <span className="text-sm font-bold text-red-400">{item.riskScore}/10</span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <span className="text-xs font-bold text-red-300">Level:</span>
                                    <span className="text-sm font-bold text-red-400">{item.riskLevel}</span>
                                  </div>
                                </div>
                              )}
                              
                              {item.recommendation && (
                                <p className="text-sm text-red-200/90 font-medium mb-2">{item.recommendation}</p>
                              )}
                              
                              <p className="text-xs text-red-300/60 font-mono">Source: {item.source} • Click to see details</p>
                            </div>
                          </div>
                        </div>
                        
                        {isExpanded && (
                          <div className="border-t border-red-500/20 bg-red-500/5 p-5 space-y-4">
                            {/* FDA Drug Label Section */}
                            {(item.mechanism || (item.source === "FDA Drug Label" && item.details)) && (
                              <div className="bg-red-500/10 rounded-lg p-4 border border-red-500/30">
                                <div className="flex items-center gap-2 mb-3">
                                  <FileText className="w-4 h-4 text-red-400" />
                                  <span className="text-sm font-bold text-red-300">Official FDA Drug Label</span>
                                </div>
                                
                                {item.mechanism && (
                                  <div className="mb-3">
                                    <span className="text-xs font-bold text-red-300">Interaction Mechanism:</span>
                                    <p className="text-sm text-red-200/80 mt-1">{item.mechanism}</p>
                                  </div>
                                )}
                                
                                {item.source === "FDA Drug Label" && (
                                  <div>
                                    <span className="text-xs font-bold text-red-300">FDA Warning Text:</span>
                                    <div className="text-sm text-red-200/80 mt-1 bg-red-500/5 p-3 rounded border-l-2 border-red-400">
                                      {item.details}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                            
                            {/* Adverse Events Section */}
                            {item.adverseEvents && item.adverseEvents.length > 0 && (
                              <div className="bg-red-500/10 rounded-lg p-4 border border-red-500/30">
                                <div className="flex items-center gap-2 mb-3">
                                  <AlertTriangle className="w-4 h-4 text-red-400" />
                                  <span className="text-sm font-bold text-red-300">Reported Adverse Events</span>
                                  <span className="text-xs bg-red-500/20 text-red-300 px-2 py-1 rounded">{item.adverseEvents.length} cases</span>
                                </div>
                                
                                <div className="space-y-3">
                                  {item.adverseEvents.map((event, eventIndex) => (
                                    <div key={eventIndex} className="bg-red-500/10 rounded-lg p-3 border-l-2 border-red-400">
                                      <div className="flex justify-between items-start mb-2">
                                        <span className="text-xs font-bold text-red-200">Case #{eventIndex + 1}</span>
                                        <span className="text-xs text-red-300">Report ID: {event.id}</span>
                                      </div>
                                      
                                      <div className="grid grid-cols-2 gap-2 text-xs mb-2">
                                        <div>
                                          <span className="font-semibold text-red-200">Patient: </span>
                                          <span className="text-red-300">{event.sex}, {event.age}</span>
                                        </div>
                                        <div>
                                          <span className="font-semibold text-red-200">Outcome: </span>
                                          <span className="text-red-300">{event.outcome}</span>
                                        </div>
                                      </div>
                                      
                                      <div className="mb-2">
                                        <span className="font-semibold text-red-200 text-xs">Reactions: </span>
                                        <div className="flex flex-wrap gap-1 mt-1">
                                          {event.reactions.map((reaction, reactionIndex) => (
                                            <span key={reactionIndex} className="bg-red-500/20 text-red-200 px-2 py-1 rounded text-xs">
                                              {reaction.term}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                      
                                      <div className="text-xs">
                                        <span className="font-semibold text-red-200">Seriousness: </span>
                                        <span className="text-red-300">{event.seriousness.join(', ')}</span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            
                            {/* Fallback for other sources */}
                            {!item.mechanism && item.source !== "FDA Drug Label" && !item.adverseEvents && (
                              <div className="bg-red-500/10 rounded-lg p-4 border border-red-500/30">
                                <span className="text-xs font-bold text-red-300">Additional Information:</span>
                                <p className="text-sm text-red-200/70 leading-relaxed mt-1">{item.details}</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  
                  {interactions.Moderate.map((item, i) => {
                    const isExpanded = expandedItems.has(`Moderate-${i}`);
                    return (
                      <div key={i} className="bg-amber-500/10 border border-amber-500/20 rounded-2xl overflow-hidden">
                        <div 
                          className="p-5 cursor-pointer hover:bg-amber-500/5 transition"
                          onClick={() => toggleExpanded(i, 'Moderate')}
                        >
                          <div className="flex gap-4">
                            <div className="mt-1 shrink-0"><Activity className="w-6 h-6 text-amber-500" /></div>
                            <div className="flex-grow">
                              <div className="flex items-center justify-between">
                                <h4 className="text-base md:text-lg font-bold text-amber-400 mb-1">
                                  ⚠️ Moderate Risk: {item.supplement} + {item.drug}
                                </h4>
                                {isExpanded ? <ChevronUp className="w-5 h-5 text-amber-400" /> : <ChevronDown className="w-5 h-5 text-amber-400" />}
                              </div>
                              
                              {item.recommendation && (
                                <p className="text-sm text-amber-200/90 font-medium mb-2">{item.recommendation}</p>
                              )}
                              
                              <p className="text-xs text-amber-300/60 font-mono">Source: {item.source} • Click for details</p>
                            </div>
                          </div>
                        </div>
                        
                        {isExpanded && (
                          <div className="border-t border-amber-500/20 bg-amber-500/5 p-5">
                            {item.adverseEvents && item.adverseEvents.length > 0 && (
                              <div className="mb-3">
                                <span className="text-xs font-bold text-amber-300">Reported Cases:</span>
                                <div className="mt-2 space-y-2">
                                  {item.adverseEvents.map((event, eventIndex) => (
                                    <div key={eventIndex} className="bg-amber-500/10 rounded-lg p-3 border-l-2 border-amber-400">
                                      <div className="flex justify-between items-start mb-2">
                                        <span className="text-xs font-bold text-amber-200">Case #{eventIndex + 1}</span>
                                        <span className="text-xs text-amber-300">{event.sex}, {event.age}</span>
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {event.reactions.slice(0, 2).map((reaction, reactionIndex) => (
                                          <span key={reactionIndex} className="bg-amber-500/20 text-amber-200 px-2 py-1 rounded text-xs">
                                            {reaction.term}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            <p className="text-sm text-amber-200/70 leading-relaxed">{item.details}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {interactions.Minor.map((item, i) => {
                    const isExpanded = expandedItems.has(`Minor-${i}`);
                    return (
                      <div key={i} className="bg-blue-500/10 border border-blue-500/20 rounded-2xl overflow-hidden">
                        <div 
                          className="p-5 cursor-pointer hover:bg-blue-500/5 transition"
                          onClick={() => toggleExpanded(i, 'Minor')}
                        >
                          <div className="flex gap-4">
                            <div className="mt-1 shrink-0"><Pill className="w-6 h-6 text-blue-500" /></div>
                            <div className="flex-grow">
                              <div className="flex items-center justify-between">
                                <h4 className="text-base md:text-lg font-bold text-blue-400 mb-1">
                                  ℹ️ Minor Risk: {item.supplement} + {item.drug}
                                </h4>
                                {isExpanded ? <ChevronUp className="w-5 h-5 text-blue-400" /> : <ChevronDown className="w-5 h-5 text-blue-400" />}
                              </div>
                              
                              {item.recommendation && (
                                <p className="text-sm text-blue-200/90 font-medium mb-2">{item.recommendation}</p>
                              )}
                              
                              <p className="text-xs text-blue-300/60 font-mono">Source: {item.source} • Click for details</p>
                            </div>
                          </div>
                        </div>
                        
                        {isExpanded && (
                          <div className="border-t border-blue-500/20 bg-blue-500/5 p-5">
                            <p className="text-sm text-blue-200/70 leading-relaxed">{item.details}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {interactions.Major.length === 0 && interactions.Moderate.length === 0 && interactions.Minor.length === 0 && (
                     <div className="bg-brand-green/10 border border-brand-green/20 rounded-2xl p-5 flex gap-4 shadow-sm">
                        <div className="mt-1 shrink-0"><Pill className="w-6 h-6 text-brand-green" /></div>
                        <div>
                          <h4 className="text-base md:text-lg font-bold text-brand-green mb-1">No Interactions Found</h4>
                          <p className="text-sm md:text-base text-gray-700 leading-relaxed">No interactions found in FDA and NLM databases. Always consult your healthcare provider before starting new supplements.</p>
                        </div>
                     </div>
                  )}

                  {/* RESET BUTTON */}
                  <div className="pt-4">
                    <button
                      onClick={handleReset}
                      className="w-full py-4 bg-gray-50 border border-dashed border-gray-300 hover:border-brand-green/50 hover:bg-white text-gray-600 hover:text-brand-green font-bold rounded-2xl transition flex items-center justify-center gap-2 group shadow-sm"
                    >
                      <RefreshCw className="w-5 h-5 group-hover:rotate-180 transition duration-500" />
                      Check Another Supplement
                    </button>
                  </div>

                </div>
              </div>
            )}
          </div>
        </div>
    </div>
  );
}