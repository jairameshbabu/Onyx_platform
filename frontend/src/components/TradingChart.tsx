"use client";

import { useEffect, useRef } from "react";
import { createChart, ColorType, IChartApi, CandlestickSeries } from "lightweight-charts";

interface CandleData {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export default function TradingChart({ liveCandle }: { liveCandle: CandleData | null }) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<any>(null);

  // 1. Initialize the Chart Canvas
  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Build the chart instance with dark mode aesthetics
    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#64748b", 
      },
      grid: {
        vertLines: { color: "#1e293b", style: 1 },
        horzLines: { color: "#1e293b", style: 1 },
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: true,
        borderColor: "#334155",
      },
      rightPriceScale: {
        borderColor: "#334155",
      },
    });

    // 2. The Version 5 fix: explicitly passing CandlestickSeries into addSeries
    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981", 
      downColor: "#f43f5e", 
      borderVisible: false,
      wickUpColor: "#10b981",
      wickDownColor: "#f43f5e",
    });

    chartRef.current = chart;
    seriesRef.current = candlestickSeries;

    // Responsive resize handler
    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
    };
  }, []);

  // 3. Stream the Live Data into the Canvas
  useEffect(() => {
    if (!seriesRef.current || !liveCandle) return;
    
    // update() automatically appends new candles or modifies the existing one in real-time
    seriesRef.current.update(liveCandle);
  }, [liveCandle]);

  return <div ref={chartContainerRef} className="w-full h-full absolute inset-0 pt-10 px-2 pb-2" />;
}