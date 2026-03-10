import express from "express";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import * as cheerio from "cheerio";
import Database from "better-sqlite3";
import path from "path";

let db: any;

try {
  db = new Database("dse.db");
  // Initialize database
  db.exec(`
    CREATE TABLE IF NOT EXISTS stocks (
      ticker TEXT PRIMARY KEY,
      name TEXT,
      sector TEXT,
      price REAL,
      change REAL,
      change_percent REAL,
      volume INTEGER,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticker TEXT,
      price REAL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS portfolio (
      ticker TEXT PRIMARY KEY,
      quantity INTEGER DEFAULT 0,
      average_price REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticker TEXT,
      type TEXT, -- 'BUY' or 'SELL'
      quantity INTEGER,
      price REAL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    INSERT OR IGNORE INTO settings (key, value) VALUES ('cash_balance', '10000000');

    CREATE TABLE IF NOT EXISTS watchlist (
      ticker TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS portfolio_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total_wealth REAL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
} catch (err) {
  console.error("Database initialization failed:", err);
}

// Map of tickers to sectors (since scraping sectors might be tricky from the main page)
const TICKER_SECTORS: Record<string, string> = {
  'CRDB': 'Banking',
  'NMB': 'Banking',
  'TBL': 'Manufacturing',
  'TCCL': 'Manufacturing',
  'TPCC': 'Manufacturing',
  'VODA': 'Telecommunications',
  'DSE': 'Financial Services',
  'SWIS': 'Services',
  'TOL': 'Manufacturing',
  'PAL': 'Manufacturing',
  'TICL': 'Investment',
  'NICOL': 'Investment',
  'SWALA': 'Energy',
  'MCB': 'Banking',
  'MKCB': 'Banking',
  'MUCOBA': 'Banking',
  'YETU': 'Banking',
  'DCB': 'Banking',
  'JATU': 'Agriculture',
  'TCC': 'Manufacturing',
  'EABL': 'Manufacturing',
  'KCB': 'Banking',
  'NMG': 'Media',
  'KA': 'Aviation',
  'UCH': 'Retail',
  'ABG': 'Mining',
  'AFPR': 'Investment',
  'BAT': 'Manufacturing',
};

async function scrapeDSE() {
  try {
    console.log("Scraping DSE for real-time prices...");
    // Try homepage first
    const { data } = await axios.get("https://dse.co.tz/", {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      },
      timeout: 10000
    });
    const $ = cheerio.load(data);
    
    const stocks: any[] = [];
    
    // Look for Equity Watch table
    // It's often in a div with class "equity-watch" or similar
    let equityTable = $("table").filter((i, el) => {
      const text = $(el).text();
      return text.includes("Ticker") && (text.includes("Price") || text.includes("Close"));
    }).first();

    if (!equityTable.length) {
      console.log("Equity table not found by text, trying common selectors...");
      equityTable = $(".equity-watch table, #equity-watch table, .table-responsive table").first();
    }

    if (!equityTable.length) {
      equityTable = $("table").first();
    }
    
    equityTable.find("tr").each((i, el) => {
      const cells = $(el).find("td");
      if (cells.length >= 4) {
        const tickerRaw = $(cells[0]).text().trim().toUpperCase();
        const cleanTicker = tickerRaw.split(/\s+/)[0];
        
        // Skip if it looks like a header or empty
        if (!cleanTicker || cleanTicker === "TICKER" || cleanTicker === "SYMBOL") return;

        const priceStr = $(cells[1]).text().trim().replace(/[^0-9.]/g, '');
        const changeStr = $(cells[2]).text().trim().replace(/[^0-9.-]/g, '');
        const volumeStr = $(cells[3]).text().trim().replace(/[^0-9]/g, '');
        
        const price = parseFloat(priceStr);
        const change = parseFloat(changeStr);
        const volume = parseInt(volumeStr) || 0;
        
        if (cleanTicker.length >= 2 && cleanTicker.length <= 10 && !isNaN(price)) {
          const sector = TICKER_SECTORS[cleanTicker] || 'Other';
          
          stocks.push({
            ticker: cleanTicker,
            price,
            change,
            volume,
            sector
          });
          
          // Update DB
          const upsert = db.prepare(`
            INSERT INTO stocks (ticker, price, change, volume, sector, last_updated)
            VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(ticker) DO UPDATE SET
              price = excluded.price,
              change = excluded.change,
              volume = excluded.volume,
              sector = excluded.sector,
              last_updated = CURRENT_TIMESTAMP
          `);
          upsert.run(cleanTicker, price, change, volume, sector);
          
          // Add to history if price changed
          const lastHistory = db.prepare("SELECT price FROM history WHERE ticker = ? ORDER BY timestamp DESC LIMIT 1").get(cleanTicker) as any;
          if (!lastHistory || lastHistory.price !== price) {
            db.prepare("INSERT INTO history (ticker, price) VALUES (?, ?)").run(cleanTicker, price);
          }
        }
      }
    });
    
    if (stocks.length === 0) {
      console.log("No stocks found on homepage, attempting to scrape market overview page...");
      // Fallback to market overview page
      try {
        const { data: overviewData } = await axios.get("https://dse.co.tz/market/data/overview", {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          timeout: 10000
        });
        const $ov = cheerio.load(overviewData);
        $ov("table tr").each((i, el) => {
          const cells = $ov(el).find("td");
          if (cells.length >= 4) {
            const ticker = $ov(cells[0]).text().trim().toUpperCase().split(/\s+/)[0];
            const price = parseFloat($ov(cells[1]).text().trim().replace(/[^0-9.]/g, ''));
            if (ticker && !isNaN(price) && ticker.length >= 2) {
              // Similar upsert logic...
              const sector = TICKER_SECTORS[ticker] || 'Other';
              db.prepare(`
                INSERT INTO stocks (ticker, price, sector, last_updated)
                VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(ticker) DO UPDATE SET
                  price = excluded.price,
                  last_updated = CURRENT_TIMESTAMP
              `).run(ticker, price, sector);
              stocks.push({ ticker, price, sector });
            }
          }
        });
      } catch (e) {
        console.error("Overview scrape failed:", e);
      }
    }

    console.log(`Scraped ${stocks.length} stocks successfully.`);
    
    // Record portfolio history after successful scrape
    try {
      const portfolio = db.prepare(`
        SELECT p.quantity, s.price
        FROM portfolio p
        JOIN stocks s ON p.ticker = s.ticker
        WHERE p.quantity > 0
      `).all();
      
      const cashRow = db.prepare("SELECT value FROM settings WHERE key = 'cash_balance'").get();
      const cash = parseFloat(cashRow?.value || "0");
      
      const marketValue = portfolio.reduce((acc: number, item: any) => acc + (item.quantity * item.price), 0);
      const totalWealth = marketValue + cash;
      
      db.prepare("INSERT INTO portfolio_history (total_wealth) VALUES (?)").run(totalWealth);
    } catch (err) {
      console.error("Failed to record portfolio history:", err);
    }

    return stocks;
  } catch (error) {
    console.error("Scraping error:", error);
    return [];
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", db: !!db });
  });

  // API Routes
  app.get("/api/summary", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const totalVolume = db.prepare("SELECT SUM(volume) as total FROM stocks").get() as any;
    const gainers = db.prepare("SELECT COUNT(*) as count FROM stocks WHERE change > 0").get() as any;
    const losers = db.prepare("SELECT COUNT(*) as count FROM stocks WHERE change < 0").get() as any;
    const unchanged = db.prepare("SELECT COUNT(*) as count FROM stocks WHERE change = 0").get() as any;
    const topGainer = db.prepare("SELECT * FROM stocks ORDER BY change DESC LIMIT 1").get() as any;
    const topLoser = db.prepare("SELECT * FROM stocks ORDER BY change ASC LIMIT 1").get() as any;
    
    res.json({
      totalVolume: totalVolume?.total || 0,
      gainers: gainers?.count || 0,
      losers: losers?.count || 0,
      unchanged: unchanged?.count || 0,
      topGainer,
      topLoser
    });
  });

  app.get("/api/stocks", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const stocks = db.prepare("SELECT * FROM stocks ORDER BY ticker ASC").all();
    res.json(stocks);
  });

  app.get("/api/portfolio", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const portfolio = db.prepare(`
      SELECT p.*, s.price as current_price, s.name
      FROM portfolio p
      JOIN stocks s ON p.ticker = s.ticker
      WHERE p.quantity > 0
    `).all();
    const cash = db.prepare("SELECT value FROM settings WHERE key = 'cash_balance'").get() as any;
    res.json({ holdings: portfolio, cash: parseFloat(cash.value) });
  });

  app.post("/api/trade", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const { ticker, type, quantity, price } = req.body;
    const q = parseInt(quantity);
    const p = parseFloat(price);

    if (isNaN(q) || isNaN(p) || q <= 0) {
      return res.status(400).json({ error: "Invalid quantity or price" });
    }

    const cashRow = db.prepare("SELECT value FROM settings WHERE key = 'cash_balance'").get() as any;
    let cash = parseFloat(cashRow.value);

    db.transaction(() => {
      if (type === "BUY") {
        const cost = q * p;
        if (cash < cost) throw new Error("Insufficient funds");

        cash -= cost;
        db.prepare("UPDATE settings SET value = ? WHERE key = 'cash_balance'").run(cash.toString());

        const existing = db.prepare("SELECT * FROM portfolio WHERE ticker = ?").get(ticker) as any;
        if (existing) {
          const newQty = existing.quantity + q;
          const newAvg = (existing.average_price * existing.quantity + cost) / newQty;
          db.prepare("UPDATE portfolio SET quantity = ?, average_price = ? WHERE ticker = ?").run(newQty, newAvg, ticker);
        } else {
          db.prepare("INSERT INTO portfolio (ticker, quantity, average_price) VALUES (?, ?, ?)").run(ticker, q, p);
        }
      } else if (type === "SELL") {
        const existing = db.prepare("SELECT * FROM portfolio WHERE ticker = ?").get(ticker) as any;
        if (!existing || existing.quantity < q) throw new Error("Insufficient shares");

        const revenue = q * p;
        cash += revenue;
        db.prepare("UPDATE settings SET value = ? WHERE key = 'cash_balance'").run(cash.toString());

        const newQty = existing.quantity - q;
        if (newQty === 0) {
          db.prepare("DELETE FROM portfolio WHERE ticker = ?").run(ticker);
        } else {
          db.prepare("UPDATE portfolio SET quantity = ? WHERE ticker = ?").run(newQty, ticker);
        }
      }

      db.prepare("INSERT INTO transactions (ticker, type, quantity, price) VALUES (?, ?, ?, ?)").run(ticker, type, q, p);
    })();

    res.json({ success: true, cash });
  });

  app.get("/api/transactions", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const txs = db.prepare("SELECT * FROM transactions ORDER BY timestamp DESC LIMIT 100").all();
    res.json(txs);
  });

  app.get("/api/watchlist", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const watchlist = db.prepare("SELECT ticker FROM watchlist").all();
    res.json(watchlist.map((w: any) => w.ticker));
  });

  app.get("/api/portfolio/history", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const history = db.prepare("SELECT * FROM portfolio_history ORDER BY timestamp ASC LIMIT 100").all();
    res.json(history);
  });

  app.post("/api/watchlist", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const { ticker } = req.body;
    if (!ticker) return res.status(400).json({ error: "Ticker is required" });
    try {
      db.prepare("INSERT OR IGNORE INTO watchlist (ticker) VALUES (?)").run(ticker);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to add to watchlist" });
    }
  });

  app.delete("/api/watchlist/:ticker", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const { ticker } = req.params;
    try {
      db.prepare("DELETE FROM watchlist WHERE ticker = ?").run(ticker);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to remove from watchlist" });
    }
  });

  app.get("/api/stocks/:ticker/history", (req, res) => {
    if (!db) return res.status(500).json({ error: "Database not initialized" });
    const history = db.prepare("SELECT * FROM history WHERE ticker = ? ORDER BY timestamp DESC LIMIT 50").all(req.params.ticker);
    res.json(history);
  });

  app.post("/api/refresh", async (req, res) => {
    try {
      const stocks = await scrapeDSE();
      res.json({ success: true, count: stocks.length });
    } catch (err) {
      res.status(500).json({ error: "Refresh failed" });
    }
  });

  // Error handler
  app.use((err: any, req: any, res: any, next: any) => {
    console.error("Unhandled error:", err);
    res.status(500).json({ error: "Internal server error" });
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    
    // Initial scrape
    scrapeDSE();
    
    // Periodic scrape every 5 minutes
    setInterval(scrapeDSE, 5 * 60 * 1000);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }
}

startServer();
