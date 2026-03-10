import React, { useEffect, useState } from "react";
import { 
  TrendingUp, 
  TrendingDown, 
  RefreshCw, 
  Search, 
  BarChart3, 
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Wallet,
  Briefcase,
  History,
  Plus,
  Minus,
  X,
  Star,
  ChevronRight,
  ArrowRightLeft
} from "lucide-react";
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from "recharts";
import { motion, AnimatePresence } from "motion/react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Stock {
  ticker: string;
  name: string;
  sector: string;
  price: number;
  change: number;
  change_percent: number;
  volume: number;
  last_updated: string;
}

interface HistoryPoint {
  ticker: string;
  price: number;
  timestamp: string;
}

interface MarketSummary {
  totalVolume: number;
  gainers: number;
  losers: number;
  unchanged: number;
  topGainer: Stock | null;
  topLoser: Stock | null;
}

interface PortfolioItem extends Stock {
  quantity: number;
  average_price: number;
  current_price: number;
  total_cost: number;
  market_value: number;
  gain_loss: number;
  gain_loss_percent: number;
}

interface Transaction {
  id: number;
  ticker: string;
  type: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  timestamp: string;
}

export default function App() {
  const [stocks, setStocks] = useState<Stock[]>([]);
  const [summary, setSummary] = useState<MarketSummary | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [cash, setCash] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [portfolioHistory, setPortfolioHistory] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSector, setSelectedSector] = useState<string>("All");
  const [activeTab, setActiveTab] = useState<'market' | 'portfolio' | 'history' | 'watchlist'>('market');
  
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [tradeType, setTradeType] = useState<'BUY' | 'SELL'>('BUY');
  const [tradeQuantity, setTradeQuantity] = useState(1);

  const fetchStocks = async () => {
    try {
      const [stocksRes, summaryRes] = await Promise.all([
        fetch("/api/stocks"),
        fetch("/api/summary")
      ]);
      
      if (!stocksRes.ok || !summaryRes.ok) {
        const stocksText = await stocksRes.text();
        const summaryText = await summaryRes.text();
        throw new Error(`Server error: Stocks ${stocksRes.status}, Summary ${summaryRes.status}. Body: ${stocksText.substring(0, 100)}`);
      }

      const stocksData = await stocksRes.json();
      const summaryData = await summaryRes.json();
      
      // Ensure unique tickers
      const uniqueStocks = stocksData.filter((s: Stock, i: number, a: Stock[]) => 
        a.findIndex(t => t.ticker === s.ticker) === i
      );
      
      setStocks(uniqueStocks);
      setSummary(summaryData);
      
      if (uniqueStocks.length > 0 && !selectedTicker) {
        setSelectedTicker(uniqueStocks[0].ticker);
      }
    } catch (error) {
      console.error("Failed to fetch stocks:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchPortfolio = async () => {
    try {
      const res = await fetch("/api/portfolio");
      const data = await res.json();
      const holdings = data.holdings.map((item: any) => {
        const total_cost = item.quantity * item.average_price;
        const market_value = item.quantity * item.current_price;
        const gain_loss = market_value - total_cost;
        const gain_loss_percent = total_cost > 0 ? (gain_loss / total_cost) * 100 : 0;
        return {
          ...item,
          total_cost,
          market_value,
          gain_loss,
          gain_loss_percent
        };
      });
      setPortfolio(holdings);
      setCash(data.cash);
    } catch (error) {
      console.error("Failed to fetch portfolio:", error);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await fetch("/api/transactions");
      const data = await res.json();
      setTransactions(data);
    } catch (error) {
      console.error("Failed to fetch transactions:", error);
    }
  };

  const fetchWatchlist = async () => {
    try {
      const res = await fetch("/api/watchlist");
      const data = await res.json();
      setWatchlist(data);
    } catch (error) {
      console.error("Failed to fetch watchlist:", error);
    }
  };

  const fetchPortfolioHistory = async () => {
    try {
      const res = await fetch("/api/portfolio/history");
      const data = await res.json();
      setPortfolioHistory(data);
    } catch (error) {
      console.error("Failed to fetch portfolio history:", error);
    }
  };

  const toggleWatchlist = async (ticker: string) => {
    const isWatched = watchlist.includes(ticker);
    try {
      if (isWatched) {
        await fetch(`/api/watchlist/${ticker}`, { method: "DELETE" });
        setWatchlist(prev => prev.filter(t => t !== ticker));
      } else {
        await fetch("/api/watchlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticker })
        });
        setWatchlist(prev => [...prev, ticker]);
      }
    } catch (error) {
      console.error("Failed to toggle watchlist:", error);
    }
  };

  const fetchHistory = async (ticker: string) => {
    try {
      const res = await fetch(`/api/stocks/${ticker}/history`);
      const data = await res.json();
      setHistory(data.reverse());
    } catch (error) {
      console.error("Failed to fetch history:", error);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetch("/api/refresh", { method: "POST" });
      await Promise.all([fetchStocks(), fetchPortfolio(), fetchTransactions(), fetchPortfolioHistory()]);
    } catch (error) {
      console.error("Refresh failed:", error);
    } finally {
      setRefreshing(false);
    }
  };

  const handleTrade = async () => {
    if (!selectedTicker) return;
    const stock = stocks.find(s => s.ticker === selectedTicker);
    if (!stock) return;

    try {
      const res = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: selectedTicker,
          type: tradeType,
          quantity: tradeQuantity,
          price: stock.price
        })
      });
      
      if (res.ok) {
        setShowTradeModal(false);
        setTradeQuantity(1);
        await Promise.all([fetchPortfolio(), fetchTransactions()]);
      } else {
        const err = await res.json();
        alert(err.error || "Trade failed");
      }
    } catch (error) {
      console.error("Trade error:", error);
    }
  };

  useEffect(() => {
    fetchStocks();
    fetchPortfolio();
    fetchTransactions();
    fetchWatchlist();
    fetchPortfolioHistory();

    const interval = setInterval(() => {
      fetchStocks();
      fetchPortfolioHistory();
    }, 60000); // Poll every minute

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (selectedTicker) {
      fetchHistory(selectedTicker);
    }
  }, [selectedTicker]);

  const filteredStocks = stocks.filter(s => 
    (selectedSector === "All" || s.sector === selectedSector) &&
    s.ticker.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const watchlistedStocks = stocks.filter(s => watchlist.includes(s.ticker));

  const sectors = ["All", ...new Set(stocks.map(s => s.sector))].filter((v, i, a) => a.indexOf(v) === i);

  const selectedStock = stocks.find(s => s.ticker === selectedTicker);
  const totalInvested = portfolio.reduce((acc, item) => acc + item.total_cost, 0);
  const marketValue = portfolio.reduce((acc, item) => acc + item.market_value, 0);
  const totalGainLoss = marketValue - totalInvested;
  const totalGainLossPercent = totalInvested > 0 ? (totalGainLoss / totalInvested) * 100 : 0;
  const totalWealth = marketValue + cash;

  const sectorAllocation = portfolio.reduce((acc: any, item) => {
    acc[item.sector] = (acc[item.sector] || 0) + item.market_value;
    return acc;
  }, {});

  const sectorData = Object.keys(sectorAllocation).map(name => ({
    name,
    value: sectorAllocation[name]
  })).sort((a, b) => b.value - a.value);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full mb-4"
        />
        <p className="text-slate-400 font-mono text-sm animate-pulse uppercase tracking-widest">Initializing Market Terminal...</p>
      </div>
    );
  }

  if (stocks.length === 0) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 text-center">
        <div className="w-16 h-16 bg-rose-500/10 rounded-2xl flex items-center justify-center mb-6 border border-rose-500/20">
          <Activity className="w-8 h-8 text-rose-400" />
        </div>
        <h2 className="text-xl font-bold text-white mb-2 uppercase tracking-tight">Market Data Unavailable</h2>
        <p className="text-slate-400 text-sm max-w-md mb-8">
          We're having trouble connecting to the DSE terminal or the market is currently offline.
        </p>
        <button 
          onClick={() => { setLoading(true); fetchStocks(); }}
          className="px-8 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-500/20 uppercase text-xs tracking-widest"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-200 font-sans overflow-hidden flex flex-col">
      {/* Background Effects */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-500/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-emerald-500/10 blur-[120px] rounded-full" />
      </div>

      {/* Header */}
      <header className="relative z-10 border-b border-slate-800/50 bg-slate-900/40 backdrop-blur-xl p-4 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20 transform rotate-3">
            <TrendingUp className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">DSE PRO</h1>
            <p className="text-[10px] uppercase tracking-widest text-slate-400 font-mono">Terminal v2.0</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 bg-slate-800/50 px-4 py-2 rounded-2xl border border-slate-700/50 shadow-inner">
            <Wallet className="w-4 h-4 text-emerald-400" />
            <div className="flex flex-col">
              <span className="text-[10px] uppercase text-slate-500 font-bold">Balance</span>
              <span className="text-sm font-mono text-white">{cash.toLocaleString()} <span className="text-[10px] opacity-50">TZS</span></span>
            </div>
          </div>
          <button 
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl transition-all disabled:opacity-50 border border-slate-700 shadow-lg"
          >
            <RefreshCw className={cn("w-5 h-5", refreshing && "animate-spin")} />
          </button>
        </div>
      </header>

      <div className="flex-1 relative z-10 flex overflow-hidden">
        {/* Sidebar Navigation */}
        <nav className="w-20 border-r border-slate-800/50 bg-slate-900/60 backdrop-blur-md flex flex-col items-center py-8 gap-8">
          <button 
            onClick={() => setActiveTab('market')}
            className={cn(
              "p-3 rounded-2xl transition-all group relative",
              activeTab === 'market' ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/40" : "text-slate-500 hover:text-slate-300"
            )}
          >
            <Activity className="w-6 h-6" />
            {activeTab === 'market' && <motion.div layoutId="nav-glow" className="absolute inset-0 bg-white/20 rounded-2xl blur-sm" />}
          </button>
          <button 
            onClick={() => setActiveTab('portfolio')}
            className={cn(
              "p-3 rounded-2xl transition-all group relative",
              activeTab === 'portfolio' ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/40" : "text-slate-500 hover:text-slate-300"
            )}
          >
            <Briefcase className="w-6 h-6" />
            {activeTab === 'portfolio' && <motion.div layoutId="nav-glow" className="absolute inset-0 bg-white/20 rounded-2xl blur-sm" />}
          </button>
          <button 
            onClick={() => setActiveTab('history')}
            className={cn(
              "p-3 rounded-2xl transition-all group relative",
              activeTab === 'history' ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/40" : "text-slate-500 hover:text-slate-300"
            )}
          >
            <History className="w-6 h-6" />
            {activeTab === 'history' && <motion.div layoutId="nav-glow" className="absolute inset-0 bg-white/20 rounded-2xl blur-sm" />}
          </button>
          <button 
            onClick={() => setActiveTab('watchlist')}
            className={cn(
              "p-3 rounded-2xl transition-all group relative",
              activeTab === 'watchlist' ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/40" : "text-slate-500 hover:text-slate-300"
            )}
          >
            <Star className="w-6 h-6" />
            {activeTab === 'watchlist' && <motion.div layoutId="nav-glow" className="absolute inset-0 bg-white/20 rounded-2xl blur-sm" />}
          </button>
        </nav>

          {/* List Panel */}
        <div className="w-96 border-r border-slate-800/50 bg-slate-900/20 backdrop-blur-sm flex flex-col">
          <div className="p-4 space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input 
                type="text" 
                placeholder="Search assets..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl py-2 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
              />
            </div>

            {activeTab === 'market' && (
              <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                {sectors.map(sector => (
                  <button
                    key={sector}
                    onClick={() => setSelectedSector(sector)}
                    className={cn(
                      "px-3 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition-all border",
                      selectedSector === sector 
                        ? "bg-indigo-600 border-indigo-500 text-white" 
                        : "bg-slate-800/50 border-slate-700 text-slate-400 hover:text-slate-300"
                    )}
                  >
                    {sector}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
            {activeTab === 'market' && (
              <div key="market-list-container" className="space-y-1">
                {filteredStocks.map((stock) => (
                  <motion.div
                    key={`market-${stock.ticker}`}
                    className="relative group"
                  >
                    <motion.button
                      whileHover={{ scale: 1.02, x: 4 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setSelectedTicker(stock.ticker)}
                      className={cn(
                        "w-full p-4 rounded-2xl flex items-center justify-between transition-all border",
                        selectedTicker === stock.ticker 
                          ? "bg-indigo-600/20 border-indigo-500/50 shadow-lg" 
                          : "bg-transparent border-transparent hover:bg-slate-800/40"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center font-bold text-xs">
                          {stock.ticker.substring(0, 3)}
                        </div>
                        <div className="text-left">
                          <div className="font-bold text-sm text-white">{stock.ticker}</div>
                          <div className="text-[10px] text-slate-500 uppercase font-mono">{stock.sector}</div>
                        </div>
                      </div>
                      <div className="text-right pr-8">
                        <div className="font-mono text-sm text-white">{stock.price.toLocaleString()}</div>
                        <div className={cn(
                          "text-[10px] font-bold",
                          stock.change >= 0 ? "text-emerald-400" : "text-rose-400"
                        )}>
                          {stock.change > 0 ? "+" : ""}{stock.change}
                        </div>
                      </div>
                    </motion.button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleWatchlist(stock.ticker);
                      }}
                      className={cn(
                        "absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-lg transition-all",
                        watchlist.includes(stock.ticker) ? "text-amber-400" : "text-slate-600 hover:text-slate-400"
                      )}
                    >
                      <Star className={cn("w-4 h-4", watchlist.includes(stock.ticker) && "fill-amber-400")} />
                    </button>
                  </motion.div>
                ))}
              </div>
            )}

            {activeTab === 'watchlist' && (
              <div key="watchlist-list-container" className="space-y-1">
                <div className="px-4 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Your Watchlist</div>
                {watchlistedStocks.length === 0 ? (
                  <div className="p-8 text-center">
                    <Star className="w-8 h-8 text-slate-700 mx-auto mb-2" />
                    <p className="text-xs text-slate-500">Your watchlist is empty</p>
                  </div>
                ) : (
                  watchlistedStocks.map((stock) => (
                    <motion.div
                      key={`watchlist-${stock.ticker}`}
                      className="relative group"
                    >
                      <motion.button
                        whileHover={{ scale: 1.02, x: 4 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => setSelectedTicker(stock.ticker)}
                        className={cn(
                          "w-full p-4 rounded-2xl flex items-center justify-between transition-all border",
                          selectedTicker === stock.ticker 
                            ? "bg-indigo-600/20 border-indigo-500/50 shadow-lg" 
                            : "bg-transparent border-transparent hover:bg-slate-800/40"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center font-bold text-xs">
                            {stock.ticker.substring(0, 3)}
                          </div>
                          <div className="text-left">
                            <div className="font-bold text-sm text-white">{stock.ticker}</div>
                            <div className="text-[10px] text-slate-500 uppercase font-mono">{stock.sector}</div>
                          </div>
                        </div>
                        <div className="text-right pr-8">
                          <div className="font-mono text-sm text-white">{stock.price.toLocaleString()}</div>
                          <div className={cn(
                            "text-[10px] font-bold",
                            stock.change >= 0 ? "text-emerald-400" : "text-rose-400"
                          )}>
                            {stock.change > 0 ? "+" : ""}{stock.change}
                          </div>
                        </div>
                      </motion.button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlist(stock.ticker);
                        }}
                        className="absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-lg text-amber-400"
                      >
                        <Star className="w-4 h-4 fill-amber-400" />
                      </button>
                    </motion.div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'portfolio' && (
              <div className="p-4 space-y-4">
                <div className="bg-indigo-600/10 border border-indigo-500/30 rounded-2xl p-4">
                  <div className="text-[10px] font-bold text-indigo-400 uppercase mb-1">Portfolio Value</div>
                  <div className="text-2xl font-mono font-bold text-white">{marketValue.toLocaleString()}</div>
                  <div className={cn(
                    "text-xs font-bold mt-1",
                    totalGainLoss >= 0 ? "text-emerald-400" : "text-rose-400"
                  )}>
                    {totalGainLoss >= 0 ? "+" : ""}{totalGainLoss.toLocaleString()} ({totalGainLossPercent.toFixed(2)}%)
                  </div>
                </div>
                
                <div className="space-y-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase px-2">Holdings</div>
                  {portfolio.map((item) => (
                    <motion.button
                      key={`portfolio-${item.ticker}`}
                      whileHover={{ scale: 1.02, x: 4 }}
                      onClick={() => setSelectedTicker(item.ticker)}
                      className={cn(
                        "w-full p-4 rounded-2xl flex items-center justify-between transition-all border",
                        selectedTicker === item.ticker 
                          ? "bg-indigo-600/20 border-indigo-500/50 shadow-lg" 
                          : "bg-transparent border-transparent hover:bg-slate-800/40"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center font-bold text-xs text-indigo-400">
                          {item.ticker.substring(0, 3)}
                        </div>
                        <div className="text-left">
                          <div className="font-bold text-sm text-white">{item.ticker}</div>
                          <div className="text-[10px] text-slate-500 uppercase font-mono">{item.quantity} SHARES</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-sm text-white">{item.market_value.toLocaleString()}</div>
                        <div className={cn(
                          "text-[10px] font-bold",
                          item.gain_loss >= 0 ? "text-emerald-400" : "text-rose-400"
                        )}>
                          {item.gain_loss >= 0 ? "+" : ""}{item.gain_loss_percent.toFixed(1)}%
                        </div>
                      </div>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'history' && (
              <div className="p-4 space-y-4">
                <div className="text-[10px] font-bold text-slate-500 uppercase px-2">Recent Activity</div>
                {transactions.map((tx) => (
                  <div key={tx.id} className="p-4 rounded-2xl bg-slate-800/20 border border-slate-700/30 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center",
                        tx.type === 'BUY' ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-400"
                      )}>
                        {tx.type === 'BUY' ? <Plus className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                      </div>
                      <div>
                        <div className="font-bold text-xs text-white">{tx.ticker}</div>
                        <div className="text-[9px] text-slate-500 uppercase">{new Date(tx.timestamp).toLocaleDateString()}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-xs text-white">{tx.quantity} @ {tx.price.toLocaleString()}</div>
                      <div className="text-[9px] text-slate-500 uppercase">{(tx.quantity * tx.price).toLocaleString()} TZS</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Main Workspace */}
        <main className="flex-1 p-8 overflow-y-auto">
          {activeTab === 'market' && summary && (
            <div className="max-w-5xl mx-auto mb-8 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-4 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                  <TrendingUp className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Top Gainer</div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{summary.topGainer?.ticker}</span>
                    <span className="text-xs text-emerald-400">+{summary.topGainer?.change}</span>
                  </div>
                </div>
              </div>
              <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-4 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-rose-500/20 flex items-center justify-center">
                  <TrendingDown className="w-5 h-5 text-rose-400" />
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Top Loser</div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{summary.topLoser?.ticker}</span>
                    <span className="text-xs text-rose-400">{summary.topLoser?.change}</span>
                  </div>
                </div>
              </div>
              <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-4 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center">
                  <BarChart3 className="w-5 h-5 text-indigo-400" />
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Market Breadth</div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-emerald-400">{summary.gainers} G</span>
                    <span className="text-xs text-rose-400">{summary.losers} L</span>
                    <span className="text-xs text-slate-400">{summary.unchanged} U</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'portfolio' ? (
            <div className="max-w-5xl mx-auto space-y-8">
              {/* Portfolio Dashboard */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                <div className="bg-indigo-600 border border-indigo-500 rounded-3xl p-6 shadow-xl shadow-indigo-500/20">
                  <div className="text-[10px] font-bold text-indigo-100 uppercase mb-2">Total Wealth</div>
                  <div className="text-2xl font-mono font-bold text-white">{totalWealth.toLocaleString()}</div>
                  <div className="text-[10px] text-indigo-200 mt-1 uppercase">Cash + Market Value</div>
                </div>
                <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-3xl p-6 shadow-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase mb-2">Total Invested</div>
                  <div className="text-2xl font-mono font-bold text-white">{totalInvested.toLocaleString()}</div>
                  <div className="text-[10px] text-slate-500 mt-1 uppercase">Cost Basis</div>
                </div>
                <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-3xl p-6 shadow-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase mb-2">Market Value</div>
                  <div className="text-2xl font-mono font-bold text-white">{marketValue.toLocaleString()}</div>
                  <div className="text-[10px] text-slate-500 mt-1 uppercase">Current Worth</div>
                </div>
                <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-3xl p-6 shadow-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase mb-2">Total Gain/Loss</div>
                  <div className={cn("text-2xl font-mono font-bold", totalGainLoss >= 0 ? "text-emerald-400" : "text-rose-400")}>
                    {totalGainLoss >= 0 ? "+" : ""}{totalGainLoss.toLocaleString()}
                  </div>
                  <div className={cn("text-[10px] mt-1 uppercase font-bold", totalGainLoss >= 0 ? "text-emerald-500/50" : "text-rose-500/50")}>
                    {totalGainLossPercent.toFixed(2)}% Return
                  </div>
                </div>
                <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-3xl p-6 shadow-xl">
                  <div className="text-[10px] font-bold text-slate-500 uppercase mb-2">Cash Balance</div>
                  <div className="text-2xl font-mono font-bold text-white">{cash.toLocaleString()}</div>
                  <div className="text-[10px] text-slate-500 mt-1 uppercase">Available Funds</div>
                </div>
              </div>

              {/* Portfolio Performance Chart */}
              <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-8 shadow-xl">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center">
                    <TrendingUp className="w-4 h-4 text-indigo-400" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Wealth Performance Over Time</span>
                </div>
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={portfolioHistory}>
                      <defs>
                        <linearGradient id="colorWealth" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e293b" />
                      <XAxis dataKey="timestamp" hide />
                      <YAxis 
                        domain={['auto', 'auto']}
                        orientation="right"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'monospace' }}
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: '#0f172a', 
                          border: '1px solid #334155', 
                          borderRadius: '16px',
                        }}
                        labelFormatter={(label) => new Date(label).toLocaleString()}
                        formatter={(value: any) => [value.toLocaleString() + " TZS", "Total Wealth"]}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="total_wealth" 
                        stroke="#10b981" 
                        strokeWidth={3}
                        fillOpacity={1} 
                        fill="url(#colorWealth)" 
                        animationDuration={1500}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-8 shadow-xl">
                  <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                    <Briefcase className="w-5 h-5 text-indigo-400" />
                    Holdings Analysis
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-800 text-[10px] font-bold text-slate-500 uppercase">
                          <th className="pb-4">Asset</th>
                          <th className="pb-4 text-right">Qty</th>
                          <th className="pb-4 text-right">Avg Price</th>
                          <th className="pb-4 text-right">Market Price</th>
                          <th className="pb-4 text-right">Gain/Loss</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50">
                        {portfolio.map(item => (
                          <tr key={`analysis-${item.ticker}`} className="group hover:bg-slate-800/20 transition-colors">
                            <td className="py-4">
                              <div className="font-bold text-white">{item.ticker}</div>
                              <div className="text-[10px] text-slate-500">{item.sector}</div>
                            </td>
                            <td className="py-4 text-right font-mono text-sm">{item.quantity}</td>
                            <td className="py-4 text-right font-mono text-sm">{item.average_price.toLocaleString()}</td>
                            <td className="py-4 text-right font-mono text-sm">{item.current_price.toLocaleString()}</td>
                            <td className="py-4 text-right">
                              <div className={cn("font-mono text-sm font-bold", item.gain_loss >= 0 ? "text-emerald-400" : "text-rose-400")}>
                                {item.gain_loss >= 0 ? "+" : ""}{item.gain_loss.toLocaleString()}
                              </div>
                              <div className={cn("text-[10px] font-bold", item.gain_loss >= 0 ? "text-emerald-500/50" : "text-rose-500/50")}>
                                {item.gain_loss_percent.toFixed(2)}%
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-8 shadow-xl">
                  <h3 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                    <Activity className="w-5 h-5 text-indigo-400" />
                    Diversification
                  </h3>
                  <div className="space-y-6">
                    {sectorData.map(sector => (
                      <div key={sector.name}>
                        <div className="flex justify-between text-xs font-bold mb-2">
                          <span className="text-slate-300">{sector.name}</span>
                          <span className="text-slate-500">{((sector.value / marketValue) * 100).toFixed(1)}%</span>
                        </div>
                        <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${(sector.value / marketValue) * 100}%` }}
                            className="h-full bg-indigo-500"
                          />
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1 font-mono">{sector.value.toLocaleString()} TZS</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'history' ? (
            <div className="max-w-5xl mx-auto space-y-8">
              <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-8 shadow-xl">
                <h3 className="text-xl font-bold text-white mb-8 flex items-center gap-3">
                  <History className="w-6 h-6 text-indigo-400" />
                  Transaction Ledger
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[10px] font-bold text-slate-500 uppercase">
                        <th className="pb-4">Date & Time</th>
                        <th className="pb-4">Asset</th>
                        <th className="pb-4">Type</th>
                        <th className="pb-4 text-right">Quantity</th>
                        <th className="pb-4 text-right">Price</th>
                        <th className="pb-4 text-right">Total Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50">
                      {transactions.map(tx => (
                        <tr key={`ledger-${tx.id}`} className="hover:bg-slate-800/20 transition-colors">
                          <td className="py-4 text-xs text-slate-400">
                            {new Date(tx.timestamp).toLocaleString()}
                          </td>
                          <td className="py-4">
                            <div className="font-bold text-white">{tx.ticker}</div>
                          </td>
                          <td className="py-4">
                            <span className={cn(
                              "px-2 py-1 rounded-md text-[9px] font-bold uppercase",
                              tx.type === 'BUY' ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
                            )}>
                              {tx.type}
                            </span>
                          </td>
                          <td className="py-4 text-right font-mono text-sm text-white">{tx.quantity}</td>
                          <td className="py-4 text-right font-mono text-sm text-white">{tx.price.toLocaleString()}</td>
                          <td className="py-4 text-right font-mono text-sm font-bold text-white">
                            {(tx.quantity * tx.price).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : selectedStock ? (
            <div className="max-w-5xl mx-auto space-y-8">
              {/* Asset Header Card */}
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-8 shadow-2xl relative overflow-hidden group"
              >
                <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/5 blur-[80px] rounded-full -translate-y-1/2 translate-x-1/2" />
                
                <div className="flex justify-between items-start relative z-10">
                  <div>
                    <div className="flex items-center gap-4">
                      <h2 className="text-6xl font-black tracking-tighter text-white">{selectedStock.ticker}</h2>
                      <button
                        onClick={() => toggleWatchlist(selectedStock.ticker)}
                        className={cn(
                          "p-2 rounded-xl transition-all border",
                          watchlist.includes(selectedStock.ticker) 
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-400" 
                            : "bg-slate-800/50 border-slate-700 text-slate-500 hover:text-slate-300"
                        )}
                      >
                        <Star className={cn("w-6 h-6", watchlist.includes(selectedStock.ticker) && "fill-amber-400")} />
                      </button>
                      <div className={cn(
                        "px-4 py-1 rounded-full text-[10px] font-bold tracking-widest border",
                        selectedStock.change >= 0 ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" : "bg-rose-500/10 border-rose-500/30 text-rose-400"
                      )}>
                        {selectedStock.change >= 0 ? "MARKET BULL" : "MARKET BEAR"}
                      </div>
                    </div>
                    <p className="text-slate-400 mt-2 font-medium">{selectedStock.name || "Dar es Salaam Stock Exchange Asset"}</p>
                    <div className="flex items-center gap-2 mt-2 text-[10px] text-slate-500 font-mono">
                      <Clock className="w-3 h-3" />
                      LAST UPDATED: {new Date(selectedStock.last_updated).toLocaleTimeString()}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-5xl font-mono font-bold text-white tracking-tighter">
                      {selectedStock.price.toLocaleString()} <span className="text-xl text-slate-500">TZS</span>
                    </div>
                    <div className={cn(
                      "flex items-center justify-end gap-2 text-xl font-mono mt-2",
                      selectedStock.change >= 0 ? "text-emerald-400" : "text-rose-400"
                    )}>
                      {selectedStock.change >= 0 ? <ArrowUpRight className="w-6 h-6" /> : <ArrowDownRight className="w-6 h-6" />}
                      {selectedStock.change > 0 ? "+" : ""}{selectedStock.change} ({((selectedStock.change / (selectedStock.price - selectedStock.change)) * 100).toFixed(2)}%)
                    </div>
                  </div>
                </div>

                <div className="mt-12 flex gap-4">
                  <button 
                    onClick={() => { setTradeType('BUY'); setShowTradeModal(true); }}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-bold py-4 rounded-2xl transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2"
                  >
                    <Plus className="w-5 h-5" /> BUY ASSET
                  </button>
                  <button 
                    onClick={() => { setTradeType('SELL'); setShowTradeModal(true); }}
                    className="flex-1 bg-slate-800 hover:bg-slate-700 text-white font-bold py-4 rounded-2xl transition-all border border-slate-700 flex items-center justify-center gap-2"
                  >
                    <Minus className="w-5 h-5" /> SELL ASSET
                  </button>
                </div>
              </motion.div>

              {/* Chart & Stats Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-8 shadow-xl">
                  <div className="flex justify-between items-center mb-8">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center">
                        <Activity className="w-4 h-4 text-indigo-400" />
                      </div>
                      <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Price Dynamics</span>
                    </div>
                    <div className="flex gap-2">
                      {['1D', '1W', '1M', '1Y'].map(p => (
                        <button key={p} className={cn(
                          "px-3 py-1 rounded-lg text-[10px] font-bold transition-all",
                          p === '1D' ? "bg-indigo-600 text-white" : "text-slate-500 hover:bg-slate-800"
                        )}>{p}</button>
                      ))}
                    </div>
                  </div>

                  <div className="h-[300px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={history}>
                        <defs>
                          <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e293b" />
                        <XAxis dataKey="timestamp" hide />
                        <YAxis 
                          domain={['auto', 'auto']}
                          orientation="right"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'monospace' }}
                        />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: '#0f172a', 
                            border: '1px solid #334155', 
                            borderRadius: '16px',
                            boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)'
                          }}
                          labelFormatter={(label) => new Date(label).toLocaleString()}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="price" 
                          stroke="#6366f1" 
                          strokeWidth={3}
                          fillOpacity={1} 
                          fill="url(#colorPrice)" 
                          animationDuration={1500}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-8">
                  {/* Neumorphic Stats */}
                  <div className="bg-slate-900/40 backdrop-blur-xl border border-slate-700/50 rounded-[32px] p-6 shadow-xl flex flex-col gap-6">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Market Cap</span>
                      <span className="text-sm font-mono text-white">---</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">24h Volume</span>
                      <span className="text-sm font-mono text-white">{selectedStock.volume.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">52w High</span>
                      <span className="text-sm font-mono text-white">---</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">52w Low</span>
                      <span className="text-sm font-mono text-white">---</span>
                    </div>
                  </div>

                  {/* Portfolio Status Card */}
                  <div className="bg-indigo-600 rounded-[32px] p-6 shadow-xl shadow-indigo-500/20 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 blur-3xl rounded-full" />
                    <div className="relative z-10">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Your Holding</span>
                      <div className="mt-2 flex items-end gap-2">
                        <span className="text-3xl font-bold text-white">
                          {portfolio.find(p => p.ticker === selectedTicker)?.quantity || 0}
                        </span>
                        <span className="text-xs text-indigo-200 mb-1 uppercase font-bold">Shares</span>
                      </div>
                      <div className="mt-4 pt-4 border-t border-white/10 flex justify-between items-center">
                        <span className="text-[10px] text-indigo-200 uppercase font-bold">Total Value</span>
                        <span className="text-sm font-mono text-white">
                          {((portfolio.find(p => p.ticker === selectedTicker)?.quantity || 0) * selectedStock.price).toLocaleString()} TZS
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="max-w-md"
              >
                <div className="w-24 h-24 bg-slate-800/50 rounded-[32px] flex items-center justify-center mx-auto mb-8 shadow-2xl border border-slate-700/50">
                  <ArrowRightLeft className="w-10 h-10 text-indigo-400" />
                </div>
                <h2 className="text-3xl font-bold text-white mb-4">Select an Asset</h2>
                <p className="text-slate-500 font-medium">Choose a security from the market list to start trading and view real-time analytics.</p>
                
                <div className="mt-12 grid grid-cols-2 gap-4">
                  <div className="bg-slate-900/40 p-6 rounded-[24px] border border-slate-700/50 text-left">
                    <div className="text-[10px] font-bold text-slate-500 uppercase mb-2">Total Wealth</div>
                    <div className="text-xl font-mono text-white">{totalWealth.toLocaleString()}</div>
                  </div>
                  <div className="bg-slate-900/40 p-6 rounded-[24px] border border-slate-700/50 text-left">
                    <div className="text-[10px] font-bold text-slate-500 uppercase mb-2">Portfolio Value</div>
                    <div className="text-xl font-mono text-white">{marketValue.toLocaleString()}</div>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </main>
      </div>

      {/* Trade Modal */}
      <AnimatePresence>
        {showTradeModal && selectedStock && (
          <div key="trade-modal-container" className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              key="trade-modal-overlay"
              initial={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTradeModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div 
              key="trade-modal-content"
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-slate-900 border border-slate-700 rounded-[32px] shadow-2xl overflow-hidden"
            >
              <div className="p-8">
                <div className="flex justify-between items-center mb-8">
                  <h3 className="text-2xl font-bold text-white">{tradeType} {selectedStock.ticker}</h3>
                  <button onClick={() => setShowTradeModal(false)} className="p-2 hover:bg-slate-800 rounded-xl">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="space-y-6">
                  <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-700">
                    <div className="flex justify-between text-[10px] font-bold text-slate-500 uppercase mb-2">
                      <span>Price per share</span>
                      <span>Market Price</span>
                    </div>
                    <div className="text-2xl font-mono text-white">{selectedStock.price.toLocaleString()} TZS</div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase mb-2 block">Quantity</label>
                    <div className="flex items-center gap-4">
                      <button 
                        onClick={() => setTradeQuantity(Math.max(1, tradeQuantity - 1))}
                        className="w-12 h-12 bg-slate-800 rounded-xl flex items-center justify-center hover:bg-slate-700 transition-all"
                      >
                        <Minus className="w-5 h-5" />
                      </button>
                      <input 
                        type="number" 
                        value={tradeQuantity}
                        onChange={(e) => setTradeQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                        className="flex-1 bg-slate-800 border border-slate-700 rounded-xl py-3 text-center text-xl font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                      />
                      <button 
                        onClick={() => setTradeQuantity(tradeQuantity + 1)}
                        className="w-12 h-12 bg-slate-800 rounded-xl flex items-center justify-center hover:bg-slate-700 transition-all"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-slate-800">
                    <div className="flex justify-between items-center mb-6">
                      <span className="text-slate-400 font-medium">Total Cost</span>
                      <span className="text-2xl font-mono font-bold text-white">{(tradeQuantity * selectedStock.price).toLocaleString()} TZS</span>
                    </div>
                    <button 
                      onClick={handleTrade}
                      className={cn(
                        "w-full py-4 rounded-2xl font-bold text-lg transition-all shadow-lg",
                        tradeType === 'BUY' ? "bg-emerald-500 hover:bg-emerald-400 text-slate-900 shadow-emerald-500/20" : "bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/20"
                      )}
                    >
                      Confirm {tradeType}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
