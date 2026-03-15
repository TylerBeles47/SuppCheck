import React, { useState, useEffect, useRef, useMemo } from "react";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  Upload,
  FileText,
  Zap,
  X,
  Loader,
  Pill,
  Activity,
  AlertTriangle,
  ExternalLink,
  PlayCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Camera,
  ScanLine,
} from "lucide-react";
import { supabase } from "../supabaseClient";
import { Link } from "react-router-dom";
import InteractionService from "../services/interactionService";
import OCRService from "../services/ocrService";

const DEMO_DRUGS = [
  { name: "Warfarin", dose: "5mg • Daily" },
  { name: "Lisinopril", dose: "10mg • Daily" },
  { name: "Metformin", dose: "500mg • Twice daily" },
  { name: "Atorvastatin", dose: "20mg • Daily" },
];

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;

export default function Home() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ingredients, setIngredients] = useState([]);
  const [interactions, setInteractions] = useState(null);

  const [userDrugs, setUserDrugs] = useState(DEMO_DRUGS);
  const [session, setSession] = useState(null);
  const [loadingMeds, setLoadingMeds] = useState(false);

  // States for accordion and grouping
  const [expandedItems, setExpandedItems] = useState(new Set());
  const [expandedGroups, setExpandedGroups] = useState(new Set());
  const [groupBy, setGroupBy] = useState("medication"); // "medication" or "supplement"

  // Camera scanning state
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [detectedText, setDetectedText] = useState("");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);

  // Grouping Logic
  const groupedInteractions = useMemo(() => {
    if (!interactions) return [];
    const grouped = {};

    const processSeverity = (list, severityName) => {
      if (!list) return;
      list.forEach((item) => {
        const groupKey = groupBy === "medication" ? item.drug : item.supplement;
        if (!grouped[groupKey]) {
          grouped[groupKey] = {
            groupName: groupKey,
            highestSeverity: severityName,
            items: [],
          };
        }
        grouped[groupKey].items.push({
          ...item,
          severityCategory: severityName,
        });
      });
    };

    if (interactions.Major) processSeverity(interactions.Major, "Major");
    if (interactions.Moderate)
      processSeverity(interactions.Moderate, "Moderate");
    if (interactions.Minor) processSeverity(interactions.Minor, "Minor");

    return Object.values(grouped);
  }, [interactions, groupBy]);

  const toggleGroupExpanded = (groupName) => {
    const newExpanded = new Set(expandedGroups);
    if (newExpanded.has(groupName)) newExpanded.delete(groupName);
    else newExpanded.add(groupName);
    setExpandedGroups(newExpanded);
  };

  const toggleExpanded = (key) => {
    const newExpanded = new Set(expandedItems);
    if (newExpanded.has(key)) newExpanded.delete(key);
    else newExpanded.add(key);
    setExpandedItems(newExpanded);
  };

  const handleGroupChange = (e) => {
    setGroupBy(e.target.value);
    setExpandedGroups(new Set());
    setExpandedItems(new Set());
  };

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

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) fetchUserMeds(session.user.id);
      else {
        setUserDrugs(DEMO_DRUGS);
        setLoadingMeds(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserMeds = async (userId) => {
    setLoadingMeds(true);
    try {
      const { data, error } = await supabase
        .from("medications")
        .select("*")
        .eq("user_id", userId);
      if (error) {
        console.error("Error fetching meds:", error);
        setUserDrugs([]);
      } else {
        setUserDrugs(data || []);
      }
    } catch (e) {
      console.error("Unexpected error fetching meds:", e);
      setUserDrugs([]);
    } finally {
      setLoadingMeds(false);
    }
  };

  const handleInitializeAccount = async () => {
    if (!session) return;
    const confirm = window.confirm(
      "This will add 4 default medications to your list. Continue?",
    );
    if (!confirm) return;

    setLoadingMeds(true);
    const medsToInsert = DEMO_DRUGS.map((med) => ({
      user_id: session.user.id,
      name: med.name,
      dose: med.dose,
    }));

    const { error } = await supabase.from("medications").insert(medsToInsert);
    if (error) alert("Error adding medications: " + error.message);
    else fetchUserMeds(session.user.id);
    setLoadingMeds(false);
  };

  const handleReset = () => {
    setFile(null);
    setPreview(null);
    setIngredients([]);
    setInteractions(null);
    setExpandedItems(new Set());
    setExpandedGroups(new Set());
    setGroupBy("medication");
    stopScanning();
  };

  const startScanning = async () => {
    try {
      setScanStatus("starting");
      setIsScanning(true);
      setDetectedText("");

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setScanStatus("scanning");

      scanIntervalRef.current = setInterval(() => {
        captureAndScan();
      }, 2500);
    } catch (err) {
      console.error("Camera error:", err);
      alert("Could not access camera. Please check permissions.");
      setIsScanning(false);
      setScanStatus("");
    }
  };

  const stopScanning = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsScanning(false);
    setScanStatus("");
    setDetectedText("");
  };

  const captureAndScan = async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0);

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8),
    );
    if (!blob) return;

    const imageFile = new File([blob], "scan-frame.jpg", {
      type: "image/jpeg",
    });

    try {
      const ocrResult = await OCRService.extractText(imageFile);
      const text = ocrResult.text || "";

      if (text.trim().length > 20) {
        setDetectedText(text);
        setScanStatus("detected");

        const capturedFile = new File([blob], "scanned-label.jpg", {
          type: "image/jpeg",
        });
        setFile(capturedFile);
        setPreview(canvas.toDataURL("image/jpeg"));

        stopScanning();
        setScanStatus("processing");

        setTimeout(() => {
          setScanStatus("");
        }, 500);
      }
    } catch (err) {
      console.error("Scan frame error:", err);
    }
  };

  useEffect(() => {
    return () => {
      if (scanIntervalRef.current) clearInterval(scanIntervalRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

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
      const ocrResult = await OCRService.extractText(file);
      const extractedText = ocrResult.text;

      if (!extractedText || extractedText.trim().length === 0) {
        alert(
          "No text detected in the image. Please upload a clearer image of the supplement label.",
        );
        setIsAnalyzing(false);
        return;
      }

      const genAI = new GoogleGenerativeAI(API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

      const drugList = userDrugs.map((d) => d.name).join(", ");

      const prompt = `
        Analyze this text extracted from a supplement label and identify the active supplement ingredients.

        Extracted Text:
        ${extractedText}

        The user's current medications (DO NOT include these as ingredients):
        ${drugList}

        Instructions:
        1. Identify and extract ONLY the active supplement ingredients (vitamins, minerals, herbs, botanicals, amino acids, etc.)
        2. Ignore inactive ingredients, fillers, preservatives, and other non-active components
        3. Do NOT include any of the user's medications listed above — they are not supplement ingredients
        4. Do NOT include dosage amounts, serving sizes, or brand names
        5. Normalize ingredient names to their standard form (e.g. "St. John's Wort" not "so johns wort extract")
        6. Return ONLY a JSON array of strings (e.g. ["St. John's Wort", "Zinc", "Vitamin C"])
        7. Do not include markdown formatting or any other text
        8. If no active ingredients are found, return an empty array []
      `;

      const result = await model.generateContent(prompt);
      const raw = result.response.text();

      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      if (!jsonMatch)
        throw new Error(
          `Gemini returned unexpected format: ${raw.substring(0, 200)}`,
        );
      const parsedIngredients = JSON.parse(jsonMatch[0]);

      setIngredients(parsedIngredients);

      const detectedSupplement = parsedIngredients[0] || "Supplement";
      const realInteractions = await InteractionService.checkInteractions(
        userDrugs,
        parsedIngredients,
      );

      setInteractions(realInteractions);

      if (session) {
        await supabase.from("history").insert([
          {
            user_id: session.user.id,
            supplement_name: detectedSupplement,
            analysis_result: `Detected ${parsedIngredients.length} ingredients. Checked against: ${drugList}`,
          },
        ]);
      }
    } catch (error) {
      console.error("Analysis error:", error);
      alert(`Analysis failed: ${error.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 md:px-6 md:py-12">
      {/* Header - Using Custom Palette */}
      <div className="text-center mb-8 md:mb-12">
        <h1 className="text-3xl md:text-5xl font-bold text-[#131C32] mb-4 leading-tight">
          Check Your Supplement{" "}
          <span className="text-[#E00846]">Interactions</span>
        </h1>
        <p className="text-[#365270] text-base md:text-lg max-w-2xl mx-auto">
          Upload a photo of your supplement label and we'll analyze potential
          interactions.
        </p>
      </div>

      <div className="flex flex-col-reverse lg:grid lg:grid-cols-12 gap-6 md:gap-8 items-start">
        {/* LEFT: Medications List */}
        <div className="w-full lg:col-span-4 space-y-6">
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Pill className="w-5 h-5 text-[#26A7DA]" />
                <h2 className="font-semibold text-[#131C32]">
                  Your Medications
                </h2>
              </div>
              {session && (
                <Link
                  to="/medications"
                  className="text-xs text-[#26A7DA] hover:text-[#131C32] flex items-center gap-1"
                >
                  Edit <ExternalLink size={12} />
                </Link>
              )}
            </div>

            <div className="space-y-3">
              {loadingMeds ? (
                <div className="flex justify-center py-4">
                  <Loader className="animate-spin text-[#26A7DA]" />
                </div>
              ) : userDrugs.length === 0 ? (
                <div className="text-center py-4">
                  <p className="text-sm text-[#365270] italic mb-3">
                    No medications found.
                  </p>
                  {session && (
                    <button
                      onClick={handleInitializeAccount}
                      className="flex items-center justify-center gap-2 w-full bg-[#26A7DA]/10 hover:bg-[#26A7DA]/20 text-[#26A7DA] border border-[#26A7DA]/50 text-xs font-bold py-2 rounded-lg transition"
                    >
                      <PlayCircle className="w-4 h-4" /> Load Demo Data
                    </button>
                  )}
                </div>
              ) : (
                userDrugs.map((drug, i) => (
                  <div
                    key={i}
                    className="flex justify-between items-center py-3 border-b border-gray-200 last:border-0"
                  >
                    <span className="font-medium text-[#131C32] text-sm md:text-base">
                      {drug.name}
                    </span>
                    <span className="text-xs text-[#365270] font-mono bg-white px-2 py-1 rounded border border-gray-200">
                      {drug.dose}
                    </span>
                  </div>
                ))
              )}
            </div>

            {!session && (
              <div className="mt-4 pt-4 border-t border-gray-200 text-xs text-[#365270] text-center">
                <Link to="/login" className="underline hover:text-[#26A7DA]">
                  Sign in
                </Link>{" "}
                to save your list.
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Analysis Area */}
        <div className="w-full lg:col-span-8">
          {!file && !interactions && !isScanning && (
            <div className="space-y-4">
              <div
                onClick={startScanning}
                className="relative group cursor-pointer"
              >
                <div className="absolute -inset-1 bg-gradient-to-r from-[#26A7DA] to-[#131C32] rounded-3xl blur opacity-10 group-hover:opacity-20 transition duration-1000"></div>
                <div className="relative h-[200px] md:h-[300px] bg-gray-50 border-2 border-dashed border-gray-300 rounded-3xl flex flex-col items-center justify-center text-gray-500 hover:border-[#26A7DA]/50 transition shadow-sm">
                  <div className="p-4 bg-white rounded-full mb-4 group-hover:scale-110 transition shadow-md">
                    <Camera className="w-8 h-8 md:w-12 md:h-12 text-[#26A7DA]" />
                  </div>
                  <p className="text-lg font-bold text-[#131C32] group-hover:text-[#26A7DA] transition">
                    Scan Supplement Label
                  </p>
                  <p className="text-sm text-[#365270] mt-2">
                    Opens camera & auto-detects text
                  </p>
                </div>
              </div>

              <div className="relative group cursor-pointer">
                <div className="relative h-[80px] bg-gray-50 border border-gray-200 rounded-2xl flex items-center justify-center text-gray-500 hover:border-[#26A7DA]/50 transition shadow-sm">
                  <input
                    type="file"
                    className="absolute inset-0 opacity-0 cursor-pointer z-50"
                    onChange={handleFileChange}
                    accept="image/*"
                  />
                  <Upload className="w-5 h-5 text-gray-400 mr-2" />
                  <p className="text-sm font-medium text-[#365270]">
                    Or upload a photo instead
                  </p>
                </div>
              </div>
            </div>
          )}

          {isScanning && (
            <div className="relative rounded-3xl overflow-hidden shadow-lg bg-[#131C32]">
              <video
                ref={videoRef}
                className="w-full h-[350px] md:h-[450px] object-cover"
                playsInline
                muted
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-8 left-8 w-12 h-12 border-t-2 border-l-2 border-[#26A7DA] rounded-tl-lg"></div>
                <div className="absolute top-8 right-8 w-12 h-12 border-t-2 border-r-2 border-[#26A7DA] rounded-tr-lg"></div>
                <div className="absolute bottom-20 left-8 w-12 h-12 border-b-2 border-l-2 border-[#26A7DA] rounded-bl-lg"></div>
                <div className="absolute bottom-20 right-8 w-12 h-12 border-b-2 border-r-2 border-[#26A7DA] rounded-br-lg"></div>
                {scanStatus === "scanning" && (
                  <div
                    className="absolute left-8 right-8 h-0.5 bg-[#26A7DA]/80 animate-pulse"
                    style={{ top: "50%" }}
                  ></div>
                )}
              </div>
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[#131C32] to-transparent p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {scanStatus === "scanning" && (
                      <>
                        <ScanLine className="w-5 h-5 text-[#26A7DA] animate-pulse" />
                        <span className="text-white text-sm font-medium">
                          Scanning for text...
                        </span>
                      </>
                    )}
                    {scanStatus === "detected" && (
                      <>
                        <Zap className="w-5 h-5 text-[#26A7DA]" />
                        <span className="text-[#26A7DA] text-sm font-bold">
                          Label detected!
                        </span>
                      </>
                    )}
                    {scanStatus === "starting" && (
                      <>
                        <Loader className="w-5 h-5 text-white animate-spin" />
                        <span className="text-white text-sm">
                          Starting camera...
                        </span>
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
                    <p className="text-xs text-gray-300 truncate">
                      {detectedText.substring(0, 100)}...
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {file && !interactions && (
            <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden relative shadow-lg">
              <div className="h-[300px] md:h-[400px] w-full bg-gray-100 relative flex items-center justify-center">
                <img
                  src={preview}
                  alt="Upload"
                  className="max-h-full max-w-full object-contain"
                />
                <button
                  onClick={handleReset}
                  className="absolute top-4 right-4 bg-white/90 text-gray-700 p-2 rounded-full hover:bg-[#E00846] hover:text-white transition shadow-md"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 md:p-6 bg-gray-50 border-t border-gray-200 flex flex-col md:flex-row justify-between items-center gap-4">
                <div className="text-center md:text-left">
                  <h3 className="text-[#131C32] font-medium">Ready to scan</h3>
                  <p className="text-[#365270] text-sm">
                    Checking against {userDrugs.length} medications
                  </p>
                </div>
                <button
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                  className="w-full md:w-auto flex items-center justify-center gap-2 bg-[#131C32] hover:bg-[#365270] text-white font-bold py-3 px-8 rounded-xl transition disabled:opacity-50 shadow-md"
                >
                  {isAnalyzing ? (
                    <Loader className="w-5 h-5 animate-spin" />
                  ) : (
                    <Zap className="w-5 h-5" />
                  )}
                  {isAnalyzing ? "Analyzing..." : "Check Interactions"}
                </button>
              </div>
            </div>
          )}

          {interactions && (
            <div className="space-y-6 animate-fade-in-up">
              {/* Dynamic Detected Ingredients Banner */}
              <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 shadow-sm">
                <h3 className="text-xs md:text-sm uppercase tracking-wider text-[#131C32] font-bold mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#26A7DA]" /> Detected
                  Ingredients
                </h3>
                <div className="flex flex-wrap gap-2">
                  {ingredients.map((ing, i) => {
                    // Dynamically determine the risk level for this specific ingredient
                    let riskClass = "bg-white text-[#365270] border-gray-200"; // Default (Safe/Unknown)

                    if (
                      interactions?.Major?.some(
                        (item) => item.supplement === ing,
                      )
                    ) {
                      riskClass =
                        "bg-[#E00846]/10 text-[#E00846] border-[#E00846]/30 font-bold";
                    } else if (
                      interactions?.Moderate?.some(
                        (item) => item.supplement === ing,
                      )
                    ) {
                      riskClass =
                        "bg-amber-100 text-amber-700 border-amber-300 font-bold";
                    } else if (
                      interactions?.Minor?.some(
                        (item) => item.supplement === ing,
                      )
                    ) {
                      riskClass =
                        "bg-[#26A7DA]/10 text-[#26A7DA] border-[#26A7DA]/30 font-bold";
                    }

                    return (
                      <span
                        key={i}
                        className={`px-3 py-1 rounded-full text-xs md:text-sm shadow-sm border transition-all duration-300 ${riskClass}`}
                      >
                        {ing}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                {/* Custom Toggle Header */}
                {/* Modern Pill Segmented Control Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-3 rounded-2xl border border-gray-100 shadow-sm">
                  <div className="flex items-center gap-3">
                    <h3 className="text-xl font-bold text-[#131C32] px-2">
                      Analysis Report
                    </h3>
                    {interactions.Major.length > 0 && (
                      <span className="px-3 py-1 rounded-full bg-[#E00846]/10 text-[#E00846] text-[10px] md:text-xs font-bold border border-[#E00846]/20 uppercase">
                        MAJOR RISK
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 self-start sm:self-auto px-2 sm:px-0">
                    <span className="text-[#365270] text-sm font-medium hidden md:block">
                      View by:
                    </span>
                    <div className="flex bg-gray-100/80 p-1 rounded-full border border-gray-200 shadow-inner">
                      <button
                        onClick={() => {
                          setGroupBy("medication");
                          setExpandedGroups(new Set());
                          setExpandedItems(new Set());
                        }}
                        className={`px-4 py-1.5 text-sm font-bold rounded-full transition-all duration-300 ${
                          groupBy === "medication"
                            ? "bg-white text-[#131C32] shadow-sm border border-gray-200/50"
                            : "text-[#365270] hover:text-[#131C32]"
                        }`}
                      >
                        Medications
                      </button>
                      <button
                        onClick={() => {
                          setGroupBy("supplement");
                          setExpandedGroups(new Set());
                          setExpandedItems(new Set());
                        }}
                        className={`px-4 py-1.5 text-sm font-bold rounded-full transition-all duration-300 ${
                          groupBy === "supplement"
                            ? "bg-white text-[#131C32] shadow-sm border border-gray-200/50"
                            : "text-[#365270] hover:text-[#131C32]"
                        }`}
                      >
                        Supplements
                      </button>
                    </div>
                  </div>
                </div>

                {groupedInteractions.map((group, groupIndex) => {
                  const isGroupExpanded = expandedGroups.has(group.groupName);

                  const theme = {
                    Major: {
                      wrapper: "border-[#E00846]/30 bg-white",
                      text: "text-[#E00846]",
                      icon: AlertTriangle,
                      hover: "hover:bg-[#E00846]/5",
                    },
                    Moderate: {
                      wrapper: "border-amber-400 bg-white",
                      text: "text-amber-600",
                      icon: Activity,
                      hover: "hover:bg-amber-50",
                    },
                    Minor: {
                      wrapper: "border-[#26A7DA]/30 bg-white",
                      text: "text-[#26A7DA]",
                      icon: Pill,
                      hover: "hover:bg-[#26A7DA]/5",
                    },
                  }[group.highestSeverity];

                  const GroupIcon = theme.icon;

                  return (
                    <div
                      key={groupIndex}
                      className={`border-2 rounded-2xl overflow-hidden shadow-sm ${theme.wrapper}`}
                    >
                      <div
                        className={`p-5 cursor-pointer transition flex justify-between items-center ${theme.hover}`}
                        onClick={() => toggleGroupExpanded(group.groupName)}
                      >
                        <div className="flex items-center gap-4">
                          <div className="shrink-0">
                            <GroupIcon className={`w-6 h-6 ${theme.text}`} />
                          </div>
                          <div>
                            <h4 className={`text-lg font-bold ${theme.text}`}>
                              {group.groupName}
                            </h4>
                            <p
                              className={`text-xs font-medium ${theme.text} opacity-80`}
                            >
                              {group.items.length} interaction
                              {group.items.length > 1 ? "s" : ""} found
                            </p>
                          </div>
                        </div>
                        {isGroupExpanded ? (
                          <ChevronUp className={`w-6 h-6 ${theme.text}`} />
                        ) : (
                          <ChevronDown className={`w-6 h-6 ${theme.text}`} />
                        )}
                      </div>

                      {isGroupExpanded && (
                        <div className="border-t border-gray-100 p-4 space-y-4 bg-gray-50/50">
                          {group.items.map((item, itemIndex) => {
                            const itemKey = `${item.severityCategory}-${groupIndex}-${itemIndex}`;
                            const isItemExpanded = expandedItems.has(itemKey);

                            const itemTheme = {
                              Major: {
                                title: "text-[#E00846]",
                                bg: "bg-red-50 border-red-200",
                              },
                              Moderate: {
                                title: "text-amber-600",
                                bg: "bg-amber-50 border-amber-200",
                              },
                              Minor: {
                                title: "text-[#26A7DA]",
                                bg: "bg-blue-50 border-blue-200",
                              },
                            }[item.severityCategory];

                            const subTitle =
                              groupBy === "medication"
                                ? item.supplement
                                : item.drug;

                            return (
                              <div
                                key={itemIndex}
                                className={`border rounded-xl overflow-hidden bg-white shadow-sm ${itemTheme.bg.split(" ")[1]}`}
                              >
                                <div
                                  className="p-4 cursor-pointer hover:bg-black/5 transition"
                                  onClick={() => toggleExpanded(itemKey)}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <p
                                        className={`font-bold text-base ${itemTheme.title}`}
                                      >
                                        {item.severityCategory} Risk: {subTitle}
                                      </p>
                                      <p className="text-sm text-[#365270] leading-relaxed mt-1 line-clamp-2">
                                        {item.explanation}
                                      </p>
                                    </div>
                                    {isItemExpanded ? (
                                      <ChevronUp
                                        className={`w-5 h-5 ${itemTheme.title} shrink-0`}
                                      />
                                    ) : (
                                      <ChevronDown
                                        className={`w-5 h-5 ${itemTheme.title} shrink-0`}
                                      />
                                    )}
                                  </div>
                                </div>

                                {isItemExpanded && (
                                  <div
                                    className={`p-5 border-t space-y-4 ${itemTheme.bg}`}
                                  >
                                    <p className="text-sm text-[#365270] leading-relaxed block">
                                      {item.explanation}
                                    </p>

                                    {item.mechanism && (
                                      <div>
                                        <span className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                                          For healthcare providers
                                        </span>
                                        <p className="text-sm text-[#365270] mt-1 italic">
                                          {item.mechanism}
                                        </p>
                                      </div>
                                    )}

                                    {item.recommendation && (
                                      <div className="bg-white/60 border border-black/10 rounded-lg p-3">
                                        <span
                                          className={`text-xs font-bold uppercase tracking-wide ${itemTheme.title}`}
                                        >
                                          What to do
                                        </span>
                                        <p className="text-sm text-[#131C32] mt-1 font-medium">
                                          {item.recommendation}
                                        </p>
                                      </div>
                                    )}

                                    {item.fdaExcerpt && (
                                      <div>
                                        <div className="flex items-center gap-2 mb-2">
                                          <FileText className="w-4 h-4 text-[#365270]" />
                                          <span className="text-xs font-bold text-[#365270] uppercase tracking-wide">
                                            FDA Label Text
                                          </span>
                                        </div>
                                        <blockquote
                                          className={`text-sm text-[#365270] leading-relaxed bg-white border-l-4 p-3 rounded-r-lg italic ${itemTheme.bg.split(" ")[1]}`}
                                        >
                                          "{item.fdaExcerpt}"
                                        </blockquote>
                                      </div>
                                    )}
                                    <p className="text-[10px] uppercase tracking-wider text-gray-400 font-mono mt-2">
                                      Source: {item.source}
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {groupedInteractions.length === 0 && (
                  <div className="bg-[#26A7DA]/10 border border-[#26A7DA]/20 rounded-2xl p-5 flex gap-4 shadow-sm">
                    <div className="mt-1 shrink-0">
                      <Pill className="w-6 h-6 text-[#26A7DA]" />
                    </div>
                    <div>
                      <h4 className="text-base md:text-lg font-bold text-[#26A7DA] mb-1">
                        No Interactions Found
                      </h4>
                      <p className="text-sm text-[#365270] leading-relaxed">
                        No documented interactions found in FDA drug labels.
                        Always consult your healthcare provider before starting
                        new supplements.
                      </p>
                    </div>
                  </div>
                )}

                {interactions.clean &&
                  interactions.clean.length > 0 &&
                  groupedInteractions.length > 0 && (
                    <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
                      <p className="text-xs font-bold text-[#365270] uppercase tracking-wide mb-2">
                        Checked — no interactions found with:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {interactions.clean.map((item, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-gray-200 rounded-full text-sm text-[#365270] font-medium shadow-sm"
                          >
                            <span className="w-2 h-2 rounded-full bg-[#26A7DA] shrink-0" />
                            {item.drug}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                <div className="pt-4">
                  <button
                    onClick={handleReset}
                    className="w-full py-4 bg-gray-50 border border-dashed border-gray-300 hover:border-[#26A7DA]/50 hover:bg-white text-[#365270] hover:text-[#26A7DA] font-bold rounded-2xl transition flex items-center justify-center gap-2 group shadow-sm"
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
