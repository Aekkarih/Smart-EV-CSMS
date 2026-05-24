/**
 * =============================================================================
 * EV SIM DASHBOARD (SUT ENGINEERING) - FIXED VERSION (Date/Time Added)
 * -----------------------------------------------------------------------------
 * ✅ UI:    http://127.0.0.1:9000/sim
 * ✅ EV Load: Shows REAL data from Charger Logs (WebSocket) when Charging.
 * ✅ Zero Logic: Forces 0 when not charging.
 * ✅ Solar: Reads from ESP32 via WiFi.
 * ✅ History: Records ALL parameters (EV, Solar, Grid) per session.
 * ✅ Graphs: Full graphs for EV, Solar, and Grid.
 * ✅ Auto Log: Saves parameters to 'datalog.csv' every 1 minute (With Date/Time).
 * * Run:
 * node ev_sim_onefile.js
 * =============================================================================
 */

const http = require("http");
const https = require("https");
const fs = require("fs"); 
const path = require("path");
const { URL } = require("url");

const TARGET = "https://api.evstation-sut.it.com";
const PORT = 9000;

const httpsAgent = new https.Agent({ keepAlive: true });

// -------------------------------------
// CORS headers helper
// -------------------------------------
function setCorsHeaders(res, extra = {}) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Cache-Control": "no-store",
    ...extra,
  };
  Object.entries(headers).forEach(([k, v]) => res.setHeader(k, v));
}

function sendText(res, status, text, extraHeaders = {}) {
  res.statusCode = status;
  setCorsHeaders(res, { "Content-Type": "text/plain; charset=utf-8", ...extraHeaders });
  res.end(text);
}

function sendHtml(res, html) {
  res.statusCode = 200;
  setCorsHeaders(res, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

function serveStaticFile(res, filename, contentType) {
  const filePath = path.join(__dirname, filename);
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.end("Not Found");
    } else {
      res.statusCode = 200;
      res.setHeader("Content-Type", contentType);
      res.end(data);
    }
  });
}

// -------------------------------------
// Proxy (stream) - CMD LOG INCLUDED
// -------------------------------------
function proxyRequest(req, res) {
  if (req.url.includes('/ocpp/remote-start')) {
    console.log(`[${new Date().toLocaleTimeString()}] ⚡ CMD LOG: สั่ง START CHARGING ไปที่ Server`);
  }
  if (req.url.includes('/ocpp/remote-stop')) {
    console.log(`[${new Date().toLocaleTimeString()}] 🛑 CMD LOG: สั่ง STOP CHARGING ไปที่ Server`);
  }

  const targetUrl = new URL(req.url, TARGET);
  const forwardedHeaders = { ...req.headers };
  delete forwardedHeaders.origin;
  delete forwardedHeaders.referer;
  forwardedHeaders.host = targetUrl.host;

  const options = {
    method: req.method,
    headers: forwardedHeaders,
    agent: httpsAgent,
  };

  const proxyReq = https.request(targetUrl, options, (proxyRes) => {
    const respHeaders = { ...proxyRes.headers };
    respHeaders["access-control-allow-origin"] = "*";
    respHeaders["access-control-allow-methods"] = "GET,POST,PUT,PATCH,DELETE,OPTIONS";
    respHeaders["access-control-allow-headers"] = "Content-Type, Authorization";

    res.writeHead(proxyRes.statusCode || 200, respHeaders);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on("error", (err) => {
    console.log(`[${new Date().toLocaleTimeString()}] ❌ CMD ERROR: ${err.message}`);
    res.statusCode = 500;
    setCorsHeaders(res, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: err.message }));
  });

  req.pipe(proxyReq, { end: true });
}

// -------------------------------------
// HTML UI
// -------------------------------------
function getHtml() {
  // หมายเหตุ: ในส่วน script ด้านล่าง มีการใช้ \` และ \${} เพื่อป้องกัน Node.js แปลผลผิดพลาด
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>EV Charger SUT</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>

  <style>
    :root{
      /* ✅ SUT Orange Theme */
      --bg:#fff7ed; --card:#ffffff; --border:rgba(249, 115, 22, 0.2);
      --text:#431407; --muted:#9a3412;
      --blue:#f97316; --sky:#fb923c; 
      --green:#22c55e; --red:#ef4444;
      --shadow: 0 14px 35px rgba(234, 88, 12, 0.10); --shadow2: 0 10px 22px rgba(234, 88, 12, 0.08); --radius: 18px;

      /* Status Colors */
      --st-available-bg: rgba(34,197,94,0.12); --st-available-bd: rgba(34,197,94,0.35); --st-available-Tx: #166534;
      --st-preparing-bg: rgba(245,158,11,0.14); --st-preparing-bd: rgba(245,158,11,0.40); --st-preparing-Tx: #92400e;
      --st-charging-bg: rgba(249,115,22,0.14); --st-charging-bd: rgba(249,115,22,0.40); --st-charging-Tx: #c2410c;
      --st-finishing-bg: rgba(168,85,247,0.14); --st-finishing-bd: rgba(168,85,247,0.40); --st-finishing-Tx: #6b21a8;
      --st-default-bg: rgba(148,163,184,0.18); --st-default-bd: rgba(148,163,184,0.40); --st-default-Tx: #334155;
    }

    *{ box-sizing:border-box; }
    html, body{ height:100%; margin:0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; color: var(--text); background: var(--bg); overflow:hidden; }
    .app{ width:100vw; height:100vh; padding: 16px; display:flex; flex-direction: column; gap: 14px; }

    /* Topbar */
    .topbar{ display:flex; align-items:center; justify-content: space-between; gap:12px; padding: 14px 16px; border-radius: var(--radius); background: rgba(255,255,255,0.9); border: 1px solid var(--border); box-shadow: var(--shadow); border-bottom: 3px solid var(--blue); }
    .brand{ display:flex; align-items:center; gap: 15px; }
    .logo-img{ height: 44px; width: auto; object-fit: contain; }
    .brandText{ display:flex; flex-direction: column; gap: 2px; }
    .title{ font-size: 16px; font-weight: 1000; color: var(--blue); text-transform: uppercase; }
    .sub{ font-size: 12px; font-weight: 900; color: var(--muted); }
    .rightBadges{ display:flex; align-items:center; gap:10px; justify-content: flex-end; }
    .chip{ display:inline-flex; align-items:center; gap:8px; padding: 8px 12px; border-radius: 999px; background:#fff; border: 1px solid var(--border); box-shadow: var(--shadow2); font-size: 12px; font-weight: 1000; }
    .dot{ width: 10px; height: 10px; border-radius: 50%; background:#94a3b8; }
    .dot.ok{ background: var(--green); } .dot.bad{ background: #fb7185; }
      
    .statusBadge{ display:inline-flex; align-items:center; gap:8px; padding: 8px 12px; border-radius: 999px; font-size: 12px; font-weight: 1000; border: 1px solid var(--st-default-bd); background: var(--st-default-bg); color: var(--st-default-tx); box-shadow: var(--shadow2); line-height: 1; }
    .statusBadge .miniDot{ width: 10px; height: 10px; border-radius: 999px; background: currentColor; opacity: 0.85; }
    .statusBadge.available{ background: var(--st-available-bg); border-color: var(--st-available-bd); color: var(--st-available-tx); }
    .statusBadge.preparing{ background: var(--st-preparing-bg); border-color: var(--st-preparing-bd); color: var(--st-preparing-tx); }
    .statusBadge.charging{ background: var(--st-charging-bg); border-color: var(--st-charging-bd); color: var(--st-charging-tx); }
    .statusBadge.finishing{ background: var(--st-finishing-bg); border-color: var(--st-finishing-bd); color: var(--st-finishing-tx); }

    /* Layout */
    .main{ flex:1; min-height:0; display:grid; grid-template-columns: 320px 1fr 280px; gap: 14px; }
    @media (max-width: 1200px){ .main{ grid-template-columns: 300px 1fr; } .history-panel{ display:none; } }
    @media (max-width: 980px){ html, body{ overflow:auto; } .app{ height:auto; min-height:100vh; overflow:visible; } .main{ grid-template-columns: 1fr; } }

    .panel{ background: rgba(255,255,255,0.85); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); backdrop-filter: blur(10px); overflow:hidden; display:flex; flex-direction: column; }
    .panelHeader{ padding: 14px 16px; border-bottom: 1px solid rgba(249,115,22,0.15); display:flex; align-items:center; justify-content: space-between; }
    .panelHeader h3{ margin:0; font-size: 13px; font-weight: 1000; color: var(--blue); }
    .panelBody{ padding: 16px; display:flex; flex-direction: column; gap: 12px; flex:1; min-height:0; overflow-y:auto; }

    label{ display:block; font-size: 12px; color: var(--muted); font-weight: 1000; margin-bottom: 6px; }
    input{ width:100%; padding: 11px 12px; border-radius: 14px; border: 1px solid rgba(249,115,22,0.2); outline:none; font-size: 14px; background:#fff; }
    .grid2{ display:grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .btn{ width:100%; border:none; padding: 13px 12px; border-radius: 14px; font-weight: 1000; font-size: 13px; cursor:pointer; color:#fff; display:flex; align-items:center; justify-content:center; gap: 8px; }
    .btn:disabled{ opacity: 0.55; cursor:not-allowed; filter: grayscale(0.2); }
    .btn.sky{ background: linear-gradient(135deg, #fb923c, #f97316); box-shadow: 0 14px 30px rgba(249,115,22,0.18); }
    .btn.green{ background: linear-gradient(135deg, #22c55e, #16a34a); box-shadow: 0 14px 30px rgba(34,197,94,0.16); }
    .btn.red{ background: linear-gradient(135deg, #ef4444, #dc2626); box-shadow: 0 14px 30px rgba(239,68,68,0.14); }

    /* Widgets */
    .widget-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
    .widget-box { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 10px; text-align: center; position: relative; }
    .widget-box::after { content:''; position: absolute; top:0; left:0; width:100%; height:4px; background: var(--blue); border-radius: 12px 12px 0 0; }
    .wb-label { font-size: 10px; color: var(--muted); font-weight: bold; text-transform: uppercase; }
    .wb-val { font-size: 18px; font-weight: 900; color: var(--text); margin: 4px 0; }
    .wb-unit { font-size: 10px; color: #999; }

    /* Charts */
    /* Update Grid to show more charts */
    .charts-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; flex: 1; min-height: 400px; }
    .chart-item { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 8px; display: flex; flex-direction: column; height: 200px;}
    .chart-label { font-size: 11px; font-weight: bold; color: var(--muted); margin-bottom: 4px; }
    .chart-canv { flex: 1; width: 100%; min-height: 0; }

    /* History */
    .history-list { list-style: none; padding: 0; margin: 0; }
    .h-item { display: flex; flex-direction: column; padding: 10px; border-bottom: 1px solid rgba(0,0,0,0.05); font-size: 11px; gap:4px; background: rgba(255,255,255,0.5); border-radius: 8px; margin-bottom: 6px;}
    .h-header { display: flex; justify-content: space-between; font-weight: bold; color: var(--blue); border-bottom: 1px dashed #ccc; padding-bottom: 4px; margin-bottom: 4px;}
    .h-row { display: flex; justify-content: space-between; }
    .h-label { color: #666; }
    .h-val { font-weight: bold; color: #333; }
    .h-sec { font-weight: bold; color: var(--muted); margin-top: 4px; font-size: 10px; text-transform: uppercase; }

    /* Log */
    .logWrap{ margin-top: auto; height: 150px; border-radius: 16px; overflow:hidden; border: 1px solid rgba(249,115,22,0.2); background: #1a0a04; }
    .log{ height:100%; overflow-y:auto; padding: 14px; font-family: monospace; font-size: 11px; color: #fdba74; }
    .line{ padding: 2px 0; word-break: break-word; }
    .t{ color: #9ca3af; font-weight: 1000; margin-right: 6px; }
    .ok{ color:#4ade80; } .err{ color:#fb7185; } .info{ color:#fdba74; }
    .miniNote{ margin-top: 2px; font-size: 12px; color: var(--muted); font-weight: 900; }

    /* [INSERTED CSS] Extra styles for new sections */
    .sec-title { margin-top:12px; margin-bottom:6px; font-size:11px; font-weight:bold; color:var(--blue); text-transform:uppercase; border-bottom: 2px solid rgba(249,115,22,0.15); padding-bottom:4px; }
  </style>
</head>

<body>
  <div class="app">
    <div class="topbar">
      <div class="brand">
        <img src="logo.gif" class="logo-img" onerror="this.style.display='none'" />
        <div class="brandText">
          <div class="title">EV charger SUT of electric engineering</div>
          <div class="sub">Real-time Monitoring & Control System</div>
        </div>
      </div>
      <div class="rightBadges">
        <div class="chip"><span id="wsDot" class="dot bad"></span>WS <span class="value" id="wsText">Disconnected</span></div>
        <div id="statusBadgeTop" class="statusBadge"><span class="miniDot"></span><span id="statusTop">-</span></div>
        <div class="chip">Tx <span class="value" id="txTop">-</span></div>
      </div>
    </div>

    <div class="main">
      <div class="panel">
        <div class="panelHeader"><h3>⚙️ Control</h3><small>Connection</small></div>
        <div class="panelBody">
          <div class="grid2">
            <div><label>REST Base</label><input id="apiBase" value="http://127.0.0.1:9000" /></div>
            <div><label>WS Base</label><input id="wsBase" value="https://api.evstation-sut.it.com" /></div>
          </div>
          <div class="grid2">
            <div><label>Charger ID</label><input id="chargerId" value="CP_1" /></div>
            <div><label>idTag</label><input id="idTag" value="EV-SIM-001" /></div>
          </div>
          <button class="btn sky" onclick="connectWS()">🔌 Connect WebSocket</button>
          <button class="btn green" id="startBtn" onclick="remoteStart()" disabled>▶️ Start Charging</button>
          <button class="btn red" id="stopBtn" onclick="remoteStop()" disabled>⏹ Stop Charging</button>
           
          <div class="miniNote">💡 Status: <span id="mainStatusText">-</span></div>
          <div class="logWrap"><div id="log" class="log"><div class="line"><span class="t">[SYSTEM]</span><span class="info">Ready...</span></div></div></div>
        </div>
      </div>

      <div class="panel">
        <div class="panelHeader"><h3>📊 Real-time Dashboard</h3><small>Live Metrics</small></div>
        <div class="panelBody">
           
          <div class="sec-title">🚗 EV Charger Load (From Log)</div>
          <div class="widget-grid">
            <div class="widget-box"><div class="wb-label">Voltage</div><div class="wb-val" id="valV">0.00</div><div class="wb-unit">Volts</div></div>
            <div class="widget-box"><div class="wb-label">Current</div><div class="wb-val" id="valI">0.00</div><div class="wb-unit">Amps</div></div>
            <div class="widget-box"><div class="wb-label">Power</div><div class="wb-val" id="valW">0.00</div><div class="wb-unit">kW</div></div>
            <div class="widget-box"><div class="wb-label">Energy</div><div class="wb-val" id="valE">0.00</div><div class="wb-unit">Wh</div></div>
            <div class="widget-box"><div class="wb-label">Total</div><div class="wb-val" id="valKwh">0.00</div><div class="wb-unit">kWh</div></div>
          </div>

          <div class="sec-title">☀️ Solar Inverter (ESP32 WiFi)</div>
          <div class="widget-grid" style="grid-template-columns: repeat(3, 1fr);">
            <div class="widget-box"><div class="wb-label">Solar Power (DC)</div><div class="wb-val" id="solW">0.00</div><div class="wb-unit">kW</div></div>
            <div class="widget-box"><div class="wb-label">Solar Volt (DC) </div><div class="wb-val" id="solV">0.00</div><div class="wb-unit">Volts</div></div>
            <div class="widget-box"><div class="wb-label">Solar Current (DC)</div><div class="wb-val" id="solI">0.00</div><div class="wb-unit">Amps</div></div>
          </div>

          <div class="sec-title">🔌 Grid Net (Calculated)</div>
          <div class="widget-grid" style="grid-template-columns: repeat(3, 1fr);">
             <div class="widget-box"><div class="wb-label">Grid Power</div><div class="wb-val" id="gridW">0.00</div><div class="wb-unit">kW</div></div>
             <div class="widget-box"><div class="wb-label">Grid Volt</div><div class="wb-val" id="gridV">0.00</div><div class="wb-unit">Volts</div></div>
             <div class="widget-box"><div class="wb-label">Grid Current</div><div class="wb-val" id="gridI">0.00</div><div class="wb-unit">Amps</div></div>
          </div>

          <div class="sec-title">📈 Graphs (Real-time)</div>
          <div class="charts-grid">
            <div class="chart-item"><div class="chart-label">EV Voltage (V)</div><div class="chart-canv"><canvas id="chartV"></canvas></div></div>
            <div class="chart-item"><div class="chart-label">EV Current (I)</div><div class="chart-canv"><canvas id="chartI"></canvas></div></div>
            <div class="chart-item"><div class="chart-label">EV Power (kW)</div><div class="chart-canv"><canvas id="chartW"></canvas></div></div>
           
            <div class="chart-item"><div class="chart-label">Solar Volt (DC)</div><div class="chart-canv"><canvas id="chartSolV"></canvas></div></div>
            <div class="chart-item"><div class="chart-label">Solar Current  (I)</div><div class="chart-canv"><canvas id="chartSolI"></canvas></div></div>
            <div class="chart-item"><div class="chart-label">Solar Power(kW)</div><div class="chart-canv"><canvas id="chartSolW"></canvas></div></div>
           
            <div class="chart-item"><div class="chart-label">Grid Voltage (V)</div><div class="chart-canv"><canvas id="chartGridV"></canvas></div></div>
            <div class="chart-item"><div class="chart-label">Grid Current (I)</div><div class="chart-canv"><canvas id="chartGridI"></canvas></div></div>
            <div class="chart-item"><div class="chart-label">Grid Power (kW)</div><div class="chart-canv"><canvas id="chartGridW"></canvas></div></div>
          </div>
        </div>
      </div>

      <div class="panel history-panel">
        <div class="panelHeader"><h3>📜 History</h3><small>Full Parameter Log</small></div>
        <div class="panelBody"><ul id="historyList" class="history-list"><li style="text-align:center;color:#ccc;margin-top:20px;">No Sessions Yet</li></ul></div>
      </div>
    </div>
  </div>

<script>
  // STATE
  let ws = null, wsConnected = false, currentChargerStatus = "-", historyData = [], sessionStartMeter = 0;
  let lastHbTime = 0;

  // Globals for Calc
  let curEvW = 0, curSolW = 0, curSolV = 0, curSolI = 0, curGridV = 0;

  // ESP32 WiFi Configuration
  const ESP32_IP = "http://192.168.1.161"; 

  // CHARTS
  const chartOpts = {
    responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
    scales: { x: { display: false }, y: { beginAtZero: true, grid: { color: '#f3f3f3' } } },
    elements: { point: { radius: 0 } }, animation: false
  };
  const mkChart = (id, color) => new Chart(document.getElementById(id), {
    type: 'line', data: { labels: [], datasets: [{ data: [], borderColor: color, backgroundColor: color+'33', borderWidth: 2, fill: true, tension: 0.3 }] },
    options: chartOpts
  });

  // Init Charts (Original EV)
  let cvV = mkChart('chartV', '#f97316'), cvI = mkChart('chartI', '#3b82f6'), cvW = mkChart('chartW', '#ef4444');
  // Init Charts (Solar - Added)
  let cvSolV = mkChart('chartSolV', '#eab308'), cvSolI = mkChart('chartSolI', '#eab308'), cvSolW = mkChart('chartSolW', '#eab308');
  // Init Charts (Grid - Added)
  let cvGridV = mkChart('chartGridV', '#8b5cf6'), cvGridI = mkChart('chartGridI', '#8b5cf6'), cvGridW = mkChart('chartGridW', '#8b5cf6');


  // HELPERS
  const $ = id => document.getElementById(id);
  function logLine(msg, type="info"){
    const el = $("log"), div = document.createElement("div");
    div.className = "line";
    div.innerHTML = '<span class="t">['+new Date().toLocaleTimeString()+']</span><span class="'+(type==='ok'?'ok':type==='error'?'err':'info')+'">'+msg.replace(/</g,'&lt;')+'</span>';
    el.appendChild(div); el.scrollTop = el.scrollHeight;
  }
  function updateButtons(){
    const s = String(currentChargerStatus || "-");
    $("startBtn").disabled = !(wsConnected && s === "Preparing");
    $("stopBtn").disabled  = !(wsConnected && s === "Charging");
  }
  function statusClass(s){
    s = (s||"").toLowerCase();
    if(s=="available") return "available"; if(s=="preparing") return "preparing";
    if(s=="charging") return "charging"; if(s=="finishing") return "finishing"; return "";
  }

  // Calculation Logic
  function updateGridCalc(){
    // คำนวณ Grid = EV Load - Solar
    const gW = curEvW - curSolW; 
    const gV = curGridV; 
    
    // ถ้า Grid Volt เป็น 0 (เช่น Inverter ดับ) ให้ Grid Current เป็น 0 ด้วย
    const gI = (gV > 0) ? (gW / gV) : 0; 

    $("solW").textContent = (curSolW / 1000).toFixed(2);
    $("solV").textContent = curSolV.toFixed(2);
    // curSolI is updated in fetch/serial functions
    
    $("gridW").textContent = (gW / 1000).toFixed(2);
    $("gridV").textContent = gV.toFixed(2);
    $("gridI").textContent = gI.toFixed(2);
      
    $("gridW").style.color = (gW < 0) ? "#22c55e" : "#431407";

    // Update New Graphs (Solar & Grid)
    [cvSolV, cvSolI, cvSolW, cvGridV, cvGridI, cvGridW].forEach((c, idx) => {
        const val = [curSolV, curSolI, curSolW/1000, gV, gI, gW/1000][idx];
        if(c.data.labels.length > 50) { c.data.labels.shift(); c.data.datasets[0].data.shift(); }
        c.data.labels.push(''); c.data.datasets[0].data.push(val); c.update();
    });
  }

  // Fetch Data from ESP32 via WiFi (Works continuously)
  async function fetchESP32Data() {
    try {
      const response = await fetch(ESP32_IP + "/data");
      if (!response.ok) { return; } 
      const d = await response.json();
      
      if(d.v !== undefined) {
          curSolW = d.w; 
          curSolV = d.v;
          curGridV = d.gv; 
          curSolI = d.i; // Store Global
          
          if($("solI")) $("solI").textContent = d.i.toFixed(2);
          
          // คำนวณ Grid ใหม่ทุกครั้งที่ Solar เปลี่ยน
          updateGridCalc();
      }
    } catch (error) { }
  }
  // เรียกฟังก์ชันดึงข้อมูล Solar ทุกๆ 2 วินาที
  setInterval(fetchESP32Data, 2000); 

  // Web Serial Logic (Original Code Preserved)
  async function connectSerial() {
    if ("serial" in navigator) {
      try {
        const port = await navigator.serial.requestPort();
        await port.open({ baudRate: 115200 });
        const reader = port.readable.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
          
        logLine("🔌 USB Connected!", "ok");

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value);
          const lines = buffer.split("\\n");
          buffer = lines.pop(); 
           
          for (const line of lines) {
            try {
               const d = JSON.parse(line);
               if(d.v !== undefined) {
                  curSolW = d.w; 
                  curSolV = d.v;
                  curGridV = d.gv; 
                  curSolI = d.i; // Store Global
                  $("solI").textContent = d.i.toFixed(2);
                  updateGridCalc();
               }
            } catch(e){}
          }
        }
      } catch (err) {
        logLine("❌ USB Error: " + err, "error");
      }
    } else {
      alert("Browser not supported. Use Chrome or Edge.");
    }
  }

  // DASHBOARD UPDATE LOGIC
  function updateDashboard(v, i, w, wh){
    
    // 🔥 [จุดสำคัญ] ถ้าสถานะไม่ใช่ Charging ให้บังคับเป็น 0 ทันที
    // เพื่อป้องกันค่าค้าง หรือค่าคำนวณ Grid ผิดพลาด
    if(currentChargerStatus.toLowerCase() !== "charging") {
       v = 0; 
       i = 0; 
       w = 0; 
       // wh (Energy สะสม) ปล่อยไว้โชว์ได้ ไม่ต้องเป็น 0
    }

    const kwh = (wh / 1000).toFixed(2);
    const kw = (w / 1000).toFixed(2);
      
    // อัปเดตตัวแปร Global ของ EV Load
    curEvW = w; 
    
    // คำนวณ Grid ใหม่ทันที (เผื่อ Solar เป็น 0 แต่ EV เปลี่ยน)
    updateGridCalc();

    $("valV").textContent = v.toFixed(2); 
    $("valI").textContent = i.toFixed(2);
    $("valW").textContent = kw; 
    $("valE").textContent = wh.toFixed(2); 
    $("valKwh").textContent = kwh;
      
    [cvV, cvI, cvW].forEach((c, idx) => {
      const val = [v, i, kw][idx];
      if(c.data.labels.length > 50) { c.data.labels.shift(); c.data.datasets[0].data.shift(); }
      c.data.labels.push(''); c.data.datasets[0].data.push(val); c.update();
    });
  }

  // Save History - Record Latest of ALL Params
  function saveHistory(usedWh){
    if(usedWh < 0) return;
    
    // Capture Latest Values from Globals/DOM for Snapshot
    const snapshot = {
        time: new Date().toLocaleTimeString(),
        ev: {
            e_kwh: (usedWh/1000).toFixed(4), // Session Energy
            v: $("valV").textContent,
            i: $("valI").textContent,
            p: $("valW").textContent
        },
        solar: {
            v: $("solV").textContent,
            i: $("solI").textContent,
            p: $("solW").textContent
        },
        grid: {
            v: $("gridV").textContent,
            i: $("gridI").textContent,
            p: $("gridW").textContent
        }
    };

    historyData.unshift(snapshot);
    if(historyData.length > 10) historyData.pop();
    
    // Render detailed list
    // ✅ FIX: Escaped backticks and variables for nested template literal
    const html = historyData.map(h => \`
        <li class="h-item">
            <div class="h-header">
                <span>⏱ \${h.time}</span>
                <span>⚡ \${h.ev.e_kwh} kWh</span>
            </div>
            
            <div class="h-sec">🚗 EV Load</div>
            <div class="h-row"><span class="h-label">P:</span><span class="h-val">\${h.ev.p} kW</span> <span class="h-label">V:</span><span class="h-val">\${h.ev.v} V</span> <span class="h-label">I:</span><span class="h-val">\${h.ev.i} A</span></div>
            
            <div class="h-sec">☀️ Inverter</div>
            <div class="h-row"><span class="h-label">P:</span><span class="h-val">\${h.solar.p} kW</span> <span class="h-label">V:</span><span class="h-val">\${h.solar.v} V</span> <span class="h-label">I:</span><span class="h-val">\${h.solar.i} A</span></div>

            <div class="h-sec">🔌 Grid</div>
            <div class="h-row"><span class="h-label">P:</span><span class="h-val">\${h.grid.p} kW</span> <span class="h-label">V:</span><span class="h-val">\${h.grid.v} V</span> <span class="h-label">I:</span><span class="h-val">\${h.grid.i} A</span></div>
        </li>
    \`).join('');
    
    $("historyList").innerHTML = html;
  }

  // WEBSOCKET
  function connectWS(){
    const url = $("wsBase").value.replace('http','ws') + "/frontend/" + $("chargerId").value;
    logLine("➡️ Connect WS: " + url);
    if(ws) ws.close();
    ws = new WebSocket(url);

    ws.onopen = () => { wsConnected = true; $("wsDot").className="dot ok"; $("wsText").textContent="Connected"; logLine("✅ WS Connected", "ok"); updateButtons(); };
      
    ws.onmessage = (e) => {
      logLine("📩 " + e.data, "info");

      try {
        const d = JSON.parse(e.data);
        
        // ------------------------------------------
        // 1. Snapshot (Log บอกสถานะและค่าปัจจุบัน)
        // ------------------------------------------
        if(d.type === "charger_snapshot"){
          currentChargerStatus = d.status || "-";
          $("statusTop").textContent = currentChargerStatus;
          $("mainStatusText").textContent = currentChargerStatus;
          $("txTop").textContent = d.active_transaction_id || "-";
          $("statusBadgeTop").className = "statusBadge " + statusClass(currentChargerStatus);
          updateButtons();

          if(d.meter){
            // รับค่าจริงจาก Log ที่ส่งมา
            let p_kw = d.meter.power_kw || 0;
            let V = d.meter.voltage || 0;
            let W = p_kw * 1000;
            let I = 0;
            if(V > 0) I = W / V;

            // ส่งไปแสดงผล (ถ้าสถานะไม่ใช่ Charging ฟังก์ชันนี้จะเคลียร์เป็น 0 เอง)
            updateDashboard(V, I, W, d.meter.energy_wh || 0);
          }
        }
        
        // ------------------------------------------
        // 2. OCPP Messages
        // ------------------------------------------
        if(Array.isArray(d)){
          if(d[2] === "Heartbeat") {
             const now = Date.now();
             let msg = "💓 Heartbeat";
             if(lastHbTime > 0) msg += " (+" + ((now - lastHbTime)/1000).toFixed(0) + "s)";
             lastHbTime = now;
             logLine(msg, "info"); 
          }

          if(d[2] === "StatusNotification") {
            currentChargerStatus = d[3].status;
            $("statusTop").textContent = currentChargerStatus;
            $("mainStatusText").textContent = currentChargerStatus;
            $("statusBadgeTop").className = "statusBadge " + statusClass(currentChargerStatus);
            updateButtons();
              
            // เมื่อสถานะเปลี่ยน เรียก Dashboard เพื่อเช็ค (ถ้าไม่ใช่ Charging มันจะเคลียร์เป็น 0)
            updateDashboard(0, 0, 0, parseFloat($("valE").textContent));
          }
          if(d[2] === "StartTransaction") { 
            sessionStartMeter = d[3].meterStart || 0; 
            currentChargerStatus = "Charging";
            $("statusTop").textContent = currentChargerStatus;
            $("mainStatusText").textContent = currentChargerStatus;
            $("statusBadgeTop").className = "statusBadge " + statusClass(currentChargerStatus);
            updateButtons();
            logLine("⚡ Start Charge", "ok"); 
          }
          if(d[2] === "StopTransaction") {
            const used = (d[3].meterStop || 0) - sessionStartMeter;
            logLine("🛑 Stop Charge: " + used + " Wh", "ok");
            saveHistory(used);
          }

          // รับค่า MeterValues จริงที่ส่งมาจาก Log
          if(d[2] === "MeterValues"){
            try {
              const samples = d[3].meterValue[0].sampledValue;
              let v = parseFloat($("valV").textContent) || 0;
              let i = parseFloat($("valI").textContent) || 0;
              let w = parseFloat($("valW").textContent) * 1000 || 0;
              let wh = parseFloat($("valE").textContent) || 0;

              // แกะค่าจริงจาก Log
              samples.forEach(s => {
                const val = parseFloat(s.value);
                if(s.measurand === "Voltage") v = val;
                if(s.measurand === "Current.Import") i = val;
                if(s.measurand === "Power.Active.Import") w = val * 1000; // แปลง kW เป็น W ถ้าจำเป็น
                if(s.measurand === "Energy.Active.Import.Register") wh = val;
              });
              
              // แสดงผลค่าจริง
              updateDashboard(v, i, w, wh);
            } catch(ex){ console.error("Error parsing MeterValues", ex); }
          }
        }
      } catch(err) {
      }
    };

    ws.onclose = () => { wsConnected = false; $("wsDot").className="dot bad"; $("wsText").textContent="Disconnected"; logLine("❌ Disconnected", "error"); updateButtons(); };
  }

  // API
  async function remoteStart(){
    try {
      const res = await fetch($("apiBase").value+"/ocpp/remote-start", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ chargerId:$("chargerId").value, connectorId:1, idTag:$("idTag").value }) });
      logLine(res.ok ? "✅ START OK" : "❌ START Fail", res.ok?"ok":"error");
    } catch(e){ logLine("Error: "+e.message, "error"); }
  }
  async function remoteStop(){
    try {
      const res = await fetch($("apiBase").value+"/ocpp/remote-stop", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ chargerId:$("chargerId").value }) });
      logLine(res.ok ? "✅ STOP OK" : "❌ STOP Fail", res.ok?"ok":"error");
    } catch(e){ logLine("Error: "+e.message, "error"); }
  }

  // ==========================================================
  // [ADDED] Auto Log: Send Data to Server every 60 seconds
  // ==========================================================
  setInterval(() => {
    // Collect data from DOM to ensure we record what is seen on screen
    const txt = (id) => document.getElementById(id).textContent || "0.00";
    
    const payload = {
        ev: { v: txt("valV"), i: txt("valI"), kw: txt("valW") },
        sol: { v: txt("solV"), i: txt("solI"), kw: txt("solW") },
        grid: { v: txt("gridV"), i: txt("gridI"), kw: txt("gridW") }
    };
    
    fetch("/save-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    }).catch(err => console.error("AutoLog Error:", err));

  }, 60000); // 60,000ms = 1 Minute

</script>
</body>
</html>`;
}

// -------------------------------------
// Server
// -------------------------------------
const server = http.createServer((req, res) => {
  // [ADDED] CSV LOGGING HANDLER (Logic Only Added Here)
  if (req.method === "POST" && req.url === "/save-log") {
      let body = "";
      req.on("data", chunk => body += chunk);
      req.on("end", () => {
          try {
             const d = JSON.parse(body);
             const now = new Date();
             
             // [NEW] Separate Date and Time for easier Excel sorting
             const dateStr = now.toLocaleDateString();
             const timeStr = now.toLocaleTimeString();

             // Format: Date, Time, EV_W, EV_V, EV_I, Sol_W, Sol_V, Sol_I, Grid_W, Grid_V, Grid_I
             const line = `${dateStr},${timeStr},${d.ev.kw},${d.ev.v},${d.ev.i},${d.sol.kw},${d.sol.v},${d.sol.i},${d.grid.kw},${d.grid.v},${d.grid.i}\n`;
             
             // Append to file
             const logFile = path.join(__dirname, "datalog.csv");
             
             // Create Header if file doesn't exist
             if (!fs.existsSync(logFile)) {
                fs.writeFileSync(logFile, "Date,Time,EV_KW,EV_V,EV_I,Solar_KW,Solar_V,Solar_I,Grid_KW,Grid_V,Grid_I\n");
             }
             
             fs.appendFile(logFile, line, (err) => {
                 if(err) console.error("Log Write Error:", err);
             });
             
             res.statusCode = 200; res.end("OK");
          } catch(e) {
             res.statusCode = 500; res.end("Error");
          }
      });
      return;
  }
    
  if (req.method === "OPTIONS") { res.statusCode = 204; setCorsHeaders(res); return res.end(); }
  if (req.url === "/sim" || req.url === "/sim/") return sendHtml(res, getHtml());
  if (req.url.includes("logo.gif")) return serveStaticFile(res, "logo.gif", "image/gif");
    
  return proxyRequest(req, res);
});

server.listen(PORT, () => {
  console.log("✅ EV SIM DASHBOARD RUNNING: http://127.0.0.1:"+PORT+"/sim");
  console.log("   (Start/Stop commands will appear here in CMD)");
  console.log("   (Data will be saved to 'datalog.csv' every 1 min)");
});