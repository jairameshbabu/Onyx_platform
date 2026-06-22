"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, Zap, Terminal, Database, Server, Crosshair, BarChart2, RotateCcw, LayoutDashboard, Search, TrendingUp, TrendingDown, Globe, XCircle, ListTree, Newspaper } from "lucide-react";
import { createChart, ColorType, IChartApi, CandlestickSeries, LineSeries, HistogramSeries } from "lightweight-charts";

const Sparkline = ({ data, isUp }: { data: number[], isUp: boolean }) => {
  if (!data || data.length === 0) return <div className="h-8 w-full mt-2" />;
  const min = Math.min(...data); const max = Math.max(...data); const range = max - min || 1;
  const points = data.map((d, i) => `${(i / (data.length - 1)) * 100},${100 - ((d - min) / range) * 100}`).join(" ");
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-8 mt-3 opacity-60 group-hover:opacity-100 transition-opacity">
      <polyline points={points} fill="none" stroke={isUp ? "#10b981" : "#f43f5e"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M0,100 L0,${100 - ((data[0] - min) / range) * 100} L${points} L100,100 Z`} fill={isUp ? "rgba(16, 185, 129, 0.05)" : "rgba(244, 63, 94, 0.05)"} stroke="none" />
    </svg>
  );
}

function TradingChart({ history, liveCandle }: { history: any[], liveCandle: any }) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<any>(null); const smaSeriesRef = useRef<any>(null); const volSeriesRef = useRef<any>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;
    const chart = createChart(chartContainerRef.current, {
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#475569" },
      grid: { vertLines: { color: "rgba(30, 41, 59, 0.4)" }, horzLines: { color: "rgba(30, 41, 59, 0.4)" } },
      timeScale: { timeVisible: true, secondsVisible: true, borderColor: "#1e293b" },
      rightPriceScale: { borderColor: "#1e293b" },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, { upColor: "#10b981", downColor: "#f43f5e", borderVisible: false, wickUpColor: "#10b981", wickDownColor: "#f43f5e" });
    const smaSeries = chart.addSeries(LineSeries, { color: 'rgba(6, 182, 212, 0.6)', lineWidth: 1, crosshairMarkerVisible: false });
    const volumeSeries = chart.addSeries(HistogramSeries, { color: '#26a69a', priceFormat: { type: 'volume' }, priceScaleId: '' });
    chart.priceScale('').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

    if (history && history.length > 0) {
      try {
        const safeHistory = history.map(h => ({ ...h, time: Math.floor(h.time) }));
        candlestickSeries.setData(safeHistory);
        smaSeries.setData(safeHistory.map((h, i) => {
          const slice = safeHistory.slice(Math.max(0, i - 5), i + 1);
          return { time: h.time, value: slice.reduce((sum, curr) => sum + curr.close, 0) / slice.length };
        }));
        volumeSeries.setData(safeHistory.map(h => ({ time: h.time, value: h.value, color: h.close >= h.open ? 'rgba(16, 185, 129, 0.3)' : 'rgba(244, 63, 94, 0.3)' })));
      } catch (e) {}
    }

    chartRef.current = chart; seriesRef.current = candlestickSeries; smaSeriesRef.current = smaSeries; volSeriesRef.current = volumeSeries;
    
    const ro = new ResizeObserver(entries => {
        if (entries.length > 0) chart.applyOptions({ width: entries[0].contentRect.width, height: entries[0].contentRect.height });
    });
    ro.observe(chartContainerRef.current);
    return () => { ro.disconnect(); chart.remove(); };
  }, []); 

  useEffect(() => {
    if (seriesRef.current && liveCandle) {
        try {
            seriesRef.current.update(liveCandle);
            if (smaSeriesRef.current) smaSeriesRef.current.update({ time: liveCandle.time, value: liveCandle.close * 0.9995 });
            if (volSeriesRef.current) volSeriesRef.current.update({ time: liveCandle.time, value: liveCandle.value, color: liveCandle.close >= liveCandle.open ? 'rgba(16, 185, 129, 0.5)' : 'rgba(244, 63, 94, 0.5)' });
        } catch (e) {} 
    }
  }, [liveCandle]);

  return <div ref={chartContainerRef} className="absolute inset-0 w-full h-full" />;
}

export default function QuantDashboard() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [assets, setAssets] = useState<Record<string, any>>({});
  const [tradeTape, setTradeTape] = useState<Record<string, number[]>>({});
  const [logs, setLogs] = useState<string[]>(["[SYSTEM] Onyx Executive Architecture Initialized."]);
  const [view, setView] = useState<'overview' | 'terminal'>('overview');
  const [activeMarket, setActiveMarket] = useState<'stocks' | 'crypto'>('stocks');
  const [activeAsset, setActiveAsset] = useState("SPY");
  const [searchInput, setSearchInput] = useState("");
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [, setForceRender] = useState(0);
  
  // THE WOW FACTOR: Dynamic Crash Magnitude State
  const [crashMagnitude, setCrashMagnitude] = useState<number>(15);

  const modifiersRef = useRef<Record<string, { isCrashed: boolean, crashFactor: number }>>({});

  useEffect(() => {
    const socket = new WebSocket("ws://127.0.0.1:8000/ws/volatility");
    setWs(socket);
    socket.onopen = () => setLogs(prev => ["[NETWORK] Institutional Firehose Established.", ...prev].slice(0, 15));
    
    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type === "batch") {
          setAssets(prev => {
              const newAssets = { ...prev };
              payload.data.forEach((d: any) => {
                  const mod = modifiersRef.current[d.symbol] || { isCrashed: false, crashFactor: 1.0 };
                  newAssets[d.symbol] = {
                      ...d, price: d.price * mod.crashFactor,
                      estimated_volatility: d.estimated_volatility * (mod.isCrashed ? 6.0 : 1.0),
                      value_at_risk_95: d.value_at_risk_95 * (mod.isCrashed ? 6.0 : 1.0),
                      particle_sample: d.particle_sample.map((p: number) => p * (mod.isCrashed ? 5.0 : 1.0)),
                      candle: { ...d.candle, open: d.candle.open * mod.crashFactor, high: d.candle.high * mod.crashFactor, low: d.candle.low * mod.crashFactor, close: d.candle.close * mod.crashFactor },
                      l2_book: d.l2_book ? {
                          bids: d.l2_book.bids.map((b:any) => ({...b, price: b.price * mod.crashFactor})),
                          asks: d.l2_book.asks.map((a:any) => ({...a, price: a.price * mod.crashFactor}))
                      } : { bids: [], asks: [] }
                  };
              });
              return newAssets;
          });
          setTradeTape(prev => {
              const newTape = { ...prev };
              payload.data.forEach((d: any) => {
                  const mod = modifiersRef.current[d.symbol] || { isCrashed: false, crashFactor: 1.0 };
                  newTape[d.symbol] = [d.price * mod.crashFactor, ...(newTape[d.symbol] || [])].slice(0, 15);
              });
              return newTape;
          });
      }
      if (payload.type === "search_success") {
          setLogs(prev => [`[SYSTEM] Authorized index for ${payload.symbol}.`, ...prev].slice(0, 15));
          setActiveAsset(payload.symbol); setActiveMarket(payload.market); setView('terminal');
      }
      if (payload.type === "error") {
          setErrorToast(payload.message); setTimeout(() => setErrorToast(null), 5000); 
      }
    };
    return () => socket.close();
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchInput) return;
    let symbol = searchInput.toUpperCase().trim();
    const commonCrypto = ["BTC", "ETH", "SOL", "DOGE", "LTC", "XRP", "ADA", "AVAX", "LINK", "MATIC"];
    if (commonCrypto.includes(symbol)) symbol = `${symbol}/USD`;
    const market = symbol.includes("/") ? "crypto" : "stocks";
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ command: "search", symbol, market }));
        setSearchInput("");
    }
  };

  const triggerShock = (cmd: string) => {
    const isCrashing = cmd === 'inject_shock';
    const currentMod = modifiersRef.current[activeAsset] || { isCrashed: false, crashFactor: 1.0 };
    
    // STRICT LOCK: Prevents double crash bug
    if (isCrashing && currentMod.isCrashed) return; 
    
    if (isCrashing) {
        const factor = 1 - (crashMagnitude / 100);
        modifiersRef.current[activeAsset] = { isCrashed: true, crashFactor: factor };
        
        // AI NARRATIVE GENERATOR
        let headline = "";
        if (crashMagnitude < 10) headline = `[MACRO EVENT] Routine algorithmic sell-off observed in ${activeAsset}.`;
        else if (crashMagnitude <= 30) headline = `[MACRO EVENT] Unexpected institutional liquidation impacts ${activeAsset} depth.`;
        else if (crashMagnitude <= 60) headline = `[MACRO EVENT] CRITICAL: Severe regulatory crackdown destroys ${activeAsset} momentum!`;
        else headline = `[MACRO EVENT] BLACK SWAN: Systemic liquidity vacuum detected! ${activeAsset} structurally compromised!`;
        
        setLogs(prev => [headline, `[LOCAL SIM] ${crashMagnitude}% structural deviation executed.`, ...prev].slice(0, 15));
    } else {
        modifiersRef.current[activeAsset] = { isCrashed: false, crashFactor: 1.0 };
        setLogs(prev => [`[RECOVERY] ${activeAsset} market depth perfectly reconstructed.`, ...prev].slice(0, 15));
    }
    
    setForceRender(prev => prev + 1);
  };

  const activeData = assets[activeAsset] || { price: 0, estimated_volatility: 0, value_at_risk_95: 0, candle: null, history: [], particle_sample: [], l2_book: {bids:[], asks:[]} };
  const activeTape = tradeTape[activeAsset] || [];
  
  // THE FIX: Stable Alphabetical Sort prevents screen jumping
  const marketAssets = Object.values(assets).filter(a => a.market === activeMarket).sort((a, b) => a.symbol.localeCompare(b.symbol));

  useEffect(() => {
    if (view !== 'terminal') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(30, 41, 59, 0.5)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, canvas.height / 2); ctx.lineTo(canvas.width, canvas.height / 2); ctx.stroke();
    const scaleY = 150; 
    (activeData.particle_sample || []).forEach((vol: number) => {
      const y = canvas.height - 20 - (vol * scaleY);
      const x = (canvas.width / 2) + (Math.random() * 120 - 60);
      ctx.fillStyle = "rgba(6, 182, 212, 0.4)"; ctx.beginPath(); ctx.arc(x, y, 1, 0, Math.PI * 2); ctx.fill();
    });
    const meanY = canvas.height - 20 - (activeData.estimated_volatility * scaleY);
    ctx.strokeStyle = "#10b981"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, meanY); ctx.lineTo(canvas.width, meanY); ctx.stroke();
  }, [activeData.particle_sample, view]);

  return (
    <div className="min-h-screen bg-[#050505] text-slate-300 font-mono text-[11px] flex flex-col overflow-hidden h-screen relative selection:bg-cyan-900">
      
      {errorToast && (
        <div className="absolute top-12 left-1/2 transform -translate-x-1/2 z-50 bg-[#050505] border border-rose-500/30 text-rose-400 px-6 py-2 rounded-full flex items-center gap-3 shadow-2xl animate-pulse text-xs">
            <XCircle size={14} /> <span className="font-semibold tracking-widest uppercase">{errorToast}</span>
        </div>
      )}

      <div className="h-7 bg-[#020202] border-b border-[#111] flex items-center overflow-hidden shrink-0 relative w-full z-20">
        <div className="absolute left-0 top-0 h-full bg-[#020202] z-20 px-4 flex items-center font-bold text-slate-500 text-[9px] tracking-widest border-r border-[#111] shadow-[10px_0_15px_-5px_#020202]">
            <Globe size={10} className="mr-2 text-cyan-500"/> GLOBAL TAPE
        </div>
        <div className="flex whitespace-nowrap flex-nowrap items-center animate-marquee pl-32 w-max gap-12 opacity-80">
            {Object.values(assets).map((a, i) => {
                const baseline = a.history.length > 0 ? a.history[0].open : a.price;
                const change = ((a.price / baseline) - 1) * 100;
                return (
                    <span key={i} className="flex gap-2 items-center text-[10px]">
                        <span className="text-slate-500">{a.symbol}</span>
                        <span className="text-slate-300">${a.price.toFixed(2)}</span>
                        <span className={`font-bold ${change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {change >= 0 ? '▲' : '▼'}{Math.abs(change).toFixed(2)}%
                        </span>
                    </span>
                );
            })}
        </div>
      </div>

      <div className="p-4 flex flex-col flex-1 h-full overflow-hidden">
        <header className="flex justify-between items-center pb-4 mb-2">
          <div className="flex items-center gap-8">
            <h1 className="font-bold tracking-widest text-white flex items-center gap-2 text-sm">
              <Terminal size={16} className="text-cyan-500" />
              ONYX <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-cyan-400 border border-slate-700">PLATFORM</span>
            </h1>
            
            <div className="flex gap-2 bg-[#0a0a0a] p-1 rounded-md border border-slate-800 shadow-inner">
              <button onClick={() => setView('overview')} className={`px-4 py-1.5 flex items-center gap-2 font-bold rounded transition-all ${view === 'overview' ? 'bg-[#1e293b] text-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.1)]' : 'text-slate-500 hover:text-slate-300'}`}><LayoutDashboard size={14}/> Executive Overview</button>
              <button onClick={() => setView('terminal')} className={`px-4 py-1.5 flex items-center gap-2 font-bold rounded transition-all ${view === 'terminal' ? 'bg-[#1e293b] text-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.1)]' : 'text-slate-500 hover:text-slate-300'}`}><Activity size={14}/> Deep Terminal</button>
            </div>

            <form onSubmit={handleSearch} className="relative flex items-center">
              <Search size={14} className="absolute left-3 text-slate-500" />
              <input type="text" value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Search Ticker (e.g. META, NVDA)..." className="bg-[#0a0a0a] border border-slate-800 rounded-md pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 w-80 transition-colors placeholder-slate-600 uppercase shadow-inner" />
            </form>
          </div>

          <div className="flex items-center gap-4 text-slate-400 tracking-widest text-xs uppercase">
            <span className="flex items-center gap-1.5"><Database size={12}/> {Object.keys(assets).length} Indexed</span>
            <span className="flex items-center gap-2 bg-[#0a0a0a] px-4 py-1.5 rounded-md border border-slate-800 shadow-inner text-white">
                <span className={`w-2 h-2 rounded-full ${ws?.readyState === 1 ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse' : 'bg-rose-500'}`}></span> 
                {ws?.readyState === 1 ? 'System Live' : 'Disconnected'}
            </span>
          </div>
        </header>

        {view === 'overview' && (
          <div className="flex-1 flex flex-col gap-4 overflow-hidden h-full mt-2">
              <div className="flex gap-6 border-b border-slate-800 pb-2 px-1">
                  <button onClick={() => setActiveMarket('stocks')} className={`pb-2 text-xs font-bold transition-all relative uppercase tracking-widest ${activeMarket === 'stocks' ? 'text-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}>
                    US Equities {activeMarket === 'stocks' && <div className="absolute -bottom-2.5 left-0 w-full h-0.5 bg-cyan-400 rounded-t shadow-[0_-2px_10px_rgba(6,182,212,0.5)]" />}
                  </button>
                  <button onClick={() => setActiveMarket('crypto')} className={`pb-2 text-xs font-bold transition-all relative uppercase tracking-widest ${activeMarket === 'crypto' ? 'text-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}>
                    Digital Assets {activeMarket === 'crypto' && <div className="absolute -bottom-2.5 left-0 w-full h-0.5 bg-cyan-400 rounded-t shadow-[0_-2px_10px_rgba(6,182,212,0.5)]" />}
                  </button>
              </div>
              
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 overflow-y-auto pb-8 pr-2 pt-2 scrollbar-hide">
                  {marketAssets.map(asset => {
                      const baseline = asset.history.length > 0 ? asset.history[0].open : asset.price;
                      const change = ((asset.price / baseline) - 1) * 100;
                      const isUp = change >= 0;
                      const sparklineData = asset.history.map((h:any) => h.close);
                      sparklineData.push(asset.price);

                      return (
                          <div key={asset.symbol} onClick={() => { setActiveAsset(asset.symbol); setView('terminal'); }} 
                               className="bg-[#0a0a0a] border border-slate-800 p-4 rounded-lg hover:border-cyan-500/50 cursor-pointer transition-all hover:shadow-[0_0_20px_rgba(6,182,212,0.15)] group relative overflow-hidden flex flex-col justify-between h-[150px] shadow-lg">
                              <div>
                                <div className="flex justify-between items-start mb-2">
                                    <span className="font-bold text-white text-sm tracking-widest">{asset.symbol}</span>
                                    <span className={`flex items-center gap-1 font-bold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {isUp ? <TrendingUp size={12}/> : <TrendingDown size={12}/>} {Math.abs(change).toFixed(2)}%
                                    </span>
                                </div>
                                <div className="text-3xl font-light text-slate-200">${asset.price.toFixed(2)}</div>
                              </div>
                              <Sparkline data={sparklineData} isUp={isUp} />
                          </div>
                      );
                  })}
              </div>
          </div>
        )}

        {view === 'terminal' && (
        <div className="flex-1 grid grid-cols-12 gap-4 min-h-0 h-full overflow-hidden mt-2">
          <div className="col-span-3 flex flex-col gap-4 h-full overflow-hidden">
            <div className="bg-[#0a0a0a] border border-slate-800 p-5 relative rounded-lg shadow-lg flex-shrink-0">
              <div className="text-slate-500 uppercase tracking-widest mb-2 flex justify-between text-xs"><span>{activeAsset} L1 Pricing</span> <span className="text-emerald-500 font-bold">● LIVE</span></div>
              <div className="text-5xl font-light text-white mb-2 tracking-tight">${activeData.price.toFixed(2)}</div>
            </div>

            <div className="bg-[#0a0a0a] border border-slate-800 p-4 relative rounded-lg flex-1 overflow-hidden flex flex-col shadow-lg">
              <div className="text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2 text-[10px] border-b border-slate-800 pb-2"><ListTree size={12}/> Level 2 Market Depth</div>
              <div className="flex-1 grid grid-cols-2 gap-4 text-[10px] overflow-hidden">
                  <div className="flex flex-col gap-1.5">
                      <div className="text-slate-500 border-b border-slate-800/50 pb-1 mb-1 font-bold flex justify-between"><span>BID</span><span>SIZE</span></div>
                      {activeData.l2_book?.bids.map((b:any, i:number) => <div key={i} className="flex justify-between text-emerald-400"><span>${b.price.toFixed(2)}</span><span>{b.size.toFixed(2)}</span></div>)}
                  </div>
                  <div className="flex flex-col gap-1.5">
                      <div className="text-slate-500 border-b border-slate-800/50 pb-1 mb-1 font-bold flex justify-between"><span>ASK</span><span>SIZE</span></div>
                      {activeData.l2_book?.asks.map((a:any, i:number) => <div key={i} className="flex justify-between text-rose-400"><span>${a.price.toFixed(2)}</span><span>{a.size.toFixed(2)}</span></div>)}
                  </div>
              </div>
            </div>

            <div className="flex-1 bg-[#0a0a0a] border border-slate-800 p-5 flex flex-col rounded-lg justify-between overflow-hidden shadow-lg shrink-0">
              <div>
                  <div className="text-slate-500 uppercase tracking-widest mb-4 border-b border-slate-800 pb-3 flex items-center gap-2 text-xs"><BarChart2 size={12} /> Environmental Shock Simulator</div>
                  
                  {/* THE WOW FACTOR: Dynamic Crash Slider */}
                  <div className="flex flex-col gap-2 mb-6">
                      <div className="flex justify-between text-[9px] uppercase tracking-widest font-bold">
                          <span className="text-slate-500">Deviation Severity</span>
                          <span className={crashMagnitude > 50 ? 'text-rose-500' : 'text-cyan-500'}>{crashMagnitude}% Drop</span>
                      </div>
                      <input 
                          type="range" min="1" max="99" 
                          value={crashMagnitude} 
                          onChange={(e) => setCrashMagnitude(Number(e.target.value))} 
                          className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer"
                      />
                  </div>

                  <div className="grid grid-cols-2 gap-y-4 gap-x-2">
                    <div><div className="text-slate-500 text-[9px] uppercase tracking-widest mb-1">SMC Volatility (σ²)</div><div className="text-cyan-400 text-xs font-bold">{(activeData.estimated_volatility * 100).toFixed(2)}%</div></div>
                    <div><div className="text-slate-500 text-[9px] uppercase tracking-widest mb-1">Value at Risk</div><div className="text-rose-400 text-xs font-bold">{(activeData.value_at_risk_95 * 100).toFixed(2)}%</div></div>
                  </div>
              </div>
              <div className="flex gap-3 mt-4">
                  <button onClick={() => triggerShock('inject_shock')} className="flex-1 py-3 bg-[#1e293b] hover:bg-slate-700 border border-slate-700 rounded-md text-[10px] uppercase tracking-widest transition-colors flex items-center justify-center gap-2 font-bold active:scale-95 text-white shadow-md"><Zap size={12} className="text-rose-500"/> Execute</button>
                  <button onClick={() => triggerShock('recover_shock')} className="flex-1 py-3 bg-[#1e293b] hover:bg-slate-700 border border-slate-700 rounded-md text-[10px] uppercase tracking-widest transition-colors flex items-center justify-center gap-2 font-bold active:scale-95 text-white shadow-md"><RotateCcw size={12} className="text-emerald-500"/> Restore</button>
              </div>
            </div>
          </div>

          <div className="col-span-7 flex flex-col gap-4 h-full overflow-hidden">
            <div className="flex-1 bg-[#0a0a0a] border border-slate-800 relative rounded-lg overflow-hidden flex flex-col shadow-lg">
               <div className="absolute top-4 left-4 text-slate-500 uppercase tracking-widest z-10 px-3 py-1.5 flex items-center gap-2 text-[10px] bg-[#050505]/80 rounded shadow-md"><Crosshair size={12}/> Pricing Matrix w/ Volume • {activeAsset}</div>
               <div className="relative flex-1 w-full h-full mt-10">
                 <TradingChart key={activeAsset} history={activeData.history || []} liveCandle={activeData.candle} />
               </div>
            </div>
            <div className="h-[25%] bg-[#0a0a0a] border border-slate-800 p-5 relative flex flex-col rounded-lg shadow-lg">
              <div className="text-slate-500 uppercase tracking-widest mb-2 z-10 relative text-[10px]"><Activity size={12} className="inline mr-1 text-cyan-500"/> SMC Particle Cloud</div>
              <div className="flex-1 relative"><canvas ref={canvasRef} className="w-full h-full opacity-80 absolute inset-0" /></div>
            </div>
          </div>

          <div className="col-span-2 flex flex-col gap-4 h-full overflow-hidden">
            <div className="flex-1 bg-[#0a0a0a] border border-slate-800 p-4 flex flex-col overflow-hidden rounded-lg shadow-lg">
              <div className="text-slate-500 uppercase tracking-widest mb-3 border-b border-slate-800 pb-2 text-[10px]">Live Order Flow</div>
              <div className="flex flex-col gap-1.5 overflow-hidden">
                  <div className="flex justify-between text-slate-500 text-[9px] mb-2 font-bold tracking-widest uppercase"><span>Price</span><span>Size</span></div>
                  {activeTape.map((price, i) => (
                      <div key={i} className={`flex justify-between py-1 border-b border-slate-800/50 ${i < activeTape.length - 1 ? (price >= activeTape[i+1] ? 'text-emerald-400' : 'text-rose-400') : 'text-emerald-400'}`}>
                          <span>${price.toFixed(2)}</span><span className="text-slate-400">{(Math.random() * 2.5).toFixed(4)}</span>
                      </div>
                  ))}
              </div>
            </div>
            <div className="h-[30%] bg-[#0a0a0a] border border-slate-800 p-4 flex flex-col overflow-hidden rounded-lg shadow-lg">
              <div className="text-slate-500 uppercase tracking-widest mb-3 border-b border-slate-800 pb-2 flex items-center gap-2 text-[10px]"><Newspaper size={12}/> Live Event & News Feed</div>
              <div className="flex-1 flex flex-col gap-2.5 text-[9px] overflow-y-auto scrollbar-hide">
                {logs.map((log, i) => {
                    // Color code the news based on severity
                    let color = "text-slate-400";
                    if (log.includes("BLACK SWAN") || log.includes("CRITICAL")) color = "text-rose-400 font-bold";
                    else if (log.includes("RECOVERY") || log.includes("NETWORK")) color = "text-emerald-400";
                    else if (log.includes("MACRO")) color = "text-orange-400";
                    else if (i === 0) color = "text-cyan-400";
                    
                    return <div key={i} className={`${color} leading-relaxed`}>{log}</div>
                })}
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes marquee { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }
        .animate-marquee { display: flex; animation: marquee 120s linear infinite; }
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      `}} />
    </div>
  );
}