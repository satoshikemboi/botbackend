const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();

/* ================================
   FILE PERSISTENCE SETUP
================================ */
const DATA_FILE = path.join(__dirname, 'botState.json');

// Load saved state
let savedData = { balance: 1000, totalRuns: 0 };

if (fs.existsSync(DATA_FILE)) {
  try {
    savedData = JSON.parse(fs.readFileSync(DATA_FILE));
  } catch (err) {
    console.error("Failed to read botState.json. Using defaults.");
  }
}

// Save helper
const saveBotState = () => {
  const dataToSave = {
    balance: botStats.balance,
    totalRuns: botStats.totalRuns
  };

  fs.writeFileSync(DATA_FILE, JSON.stringify(dataToSave, null, 2));
};

/* ================================
   CORS
================================ */
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000"
];

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"]
  }
});

/* ================================
   BOT STATE
================================ */
let botStats = {
  status: 'Stopped',
  balance: savedData.balance,
  totalPL: 0.00,
  totalRuns: savedData.totalRuns,
  totalTrades: 0,
  wins: 0,
  winRate: 0.0
};

let logTicker = null;

/* ================================
   MOCK LOG MESSAGES
================================ */
const mockMessages = [
  { message: 'RSI(14) at 28.5 - Oversold condition detected.', type: 'info' },
  { message: 'MACD Signal Line crossover on 5m timeframe.', type: 'info' },
  { message: 'Checking liquidity for pair BTC/USDT...', type: 'info' },
  { message: 'Trailing stop-loss updated.', type: 'info' },
  { message: 'Bollinger Band squeeze detected.', type: 'info' },
];

/* ================================
   TRADE EXECUTION
================================ */
const executeMockTrade = () => {
  botStats.totalTrades += 1;

  const isWin = Math.random() <= 0.80; // 80% win probability
  const amount = parseFloat((Math.random() * 15 + 5).toFixed(2));

  let log;

  if (isWin) {
    botStats.totalPL += amount;
    botStats.balance += amount;
    botStats.wins += 1;

    log = { message: `Trade Closed: PROFIT +$${amount}`, type: 'success' };
  } else {
    botStats.totalPL -= amount;
    botStats.balance -= amount;

    log = { message: `Trade Closed: LOSS -$${amount}`, type: 'error' };
  }

  // Update win rate
  botStats.winRate = botStats.totalTrades > 0
    ? ((botStats.wins / botStats.totalTrades) * 100).toFixed(1)
    : 0;

  // 🔥 SAVE PERSISTENT DATA
  saveBotState();

  return log;
};

/* ================================
   BOT LOOP
================================ */
const startBot = () => {
  if (logTicker) return;

  logTicker = setInterval(() => {
    if (botStats.status !== 'Running') return;

    const isTrade = Math.random() > 0.7;
    let log;

    if (isTrade) {
      log = executeMockTrade();
      io.emit('stats-update', botStats);
    } else {
      log = mockMessages[Math.floor(Math.random() * mockMessages.length)];
    }

    io.emit('new-log', {
      time: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      ...log
    });

  }, 3000);
};

const stopBot = () => {
  if (logTicker) {
    clearInterval(logTicker);
    logTicker = null;
  }
};

/* ================================
   API ROUTES
================================ */
app.get('/api/stats', (req, res) => {
  res.json(botStats);
});

app.post('/api/toggle', (req, res) => {
  let systemMessage;

  if (botStats.status === 'Running') {

    // ===== STOP BOT =====
    botStats.status = 'Stopped';
    stopBot();

    // Reset session stats ONLY
    botStats.totalTrades = 0;
    botStats.wins = 0;
    botStats.totalPL = 0;
    botStats.winRate = 0;

    systemMessage = {
      time: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      message: 'Bot has been stopped.',
      type: 'error'
    };

  } else {

    // ===== START BOT =====
    botStats.status = 'Running';
    botStats.totalRuns += 1;

    // Reset session stats
    botStats.totalTrades = 0;
    botStats.wins = 0;
    botStats.totalPL = 0;
    botStats.winRate = 0;

    // Save because totalRuns changed
    saveBotState();

    startBot();

    systemMessage = {
      time: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      message: 'Bot is now running.',
      type: 'success'
    };
  }

  io.emit('stats-update', botStats);
  io.emit('new-log', systemMessage);

  res.json(botStats);
});

/* ================================
   SOCKET CONNECTION
================================ */
io.on('connection', (socket) => {
  console.log('Client connected');
  socket.emit('stats-update', botStats);

  socket.on('disconnect', () => {
    console.log('Client disconnected');
  });
});

/* ================================
   START SERVER
================================ */
server.listen(5000, () => {
  console.log('Server running on port 5000');
});