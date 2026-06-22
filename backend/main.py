import os
import json
import time
import asyncio
import random
import urllib.request
import websockets
import uvicorn
import logging
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from dotenv import load_dotenv
from engine import VolatilityParticleFilter

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("OnyxEngine")
load_dotenv()
app = FastAPI()

WATCHLIST_STOCKS = [
    "SPY", "QQQ", "AAPL", "NVDA", "MSFT", "AMZN", "META", "TSLA", "BRK.B", "LLY",
    "V", "JPM", "UNH", "WMT", "JNJ", "PG", "MA", "HD", "CVX", "MRK", 
    "ABBV", "KO", "PEP", "COST", "AVGO", "BAC", "MCD", "CRM", "NKE", "TGT",
    "DIS", "ADBE", "NFLX", "AMD", "INTC", "CSCO", "CMCSA", "PFE", "INTU", "VZ"
]
WATCHLIST_CRYPTO = [
    "BTC/USD", "ETH/USD", "SOL/USD", "DOGE/USD", "LTC/USD", "XRP/USD", "ADA/USD", "AVAX/USD", "LINK/USD", "MATIC/USD"
]

asset_state = {}
active_connections = {"stocks": None, "crypto": None}

def get_empty_candle(price):
    return {"time": int(time.time()), "open": price, "high": price, "low": price, "close": price, "value": 0}

def generate_backfill(current_price):
    history = []
    now = int(time.time())
    sim_price = current_price * 0.99
    for i in range(30, 0, -1):
        timestamp = now - (i * 60)
        open_p = sim_price
        close_p = sim_price * (1 + random.uniform(-0.003, 0.003))
        history.append({
            "time": timestamp, "open": round(open_p, 2),
            "high": round(max(open_p, close_p) * (1 + random.uniform(0, 0.001)), 2),
            "low": round(min(open_p, close_p) * (1 - random.uniform(0, 0.001)), 2),
            "close": round(close_p, 2),
            "value": random.randint(100, 5000)
        })
        sim_price = close_p
    return history

def generate_l2_book(price):
    bids, asks = [], []
    for i in range(1, 6):
        bids.append({"price": round(price * (1 - (i * 0.0002)), 2), "size": round(random.uniform(0.1, 15.0), 2)})
        asks.append({"price": round(price * (1 + (i * 0.0002)), 2), "size": round(random.uniform(0.1, 15.0), 2)})
    return {"bids": bids, "asks": asks}

def fetch_real_price(symbol, market):
    try:
        headers = {
            "APCA-API-KEY-ID": os.getenv("ALPACA_API_KEY"),
            "APCA-API-SECRET-KEY": os.getenv("ALPACA_SECRET_KEY"),
            "accept": "application/json"
        }
        if market == "stocks":
            url = f"https://data.alpaca.markets/v2/stocks/snapshots?symbols={symbol}&feed=iex"
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req) as response:
                data = json.loads(response.read().decode('utf-8'))
                if symbol in data:
                    snapshot = data[symbol]
                    if snapshot.get("latestTrade") and snapshot["latestTrade"].get("p"): return float(snapshot["latestTrade"]["p"])
                    elif snapshot.get("dailyBar") and snapshot["dailyBar"].get("c"): return float(snapshot["dailyBar"]["c"])
        else:
            url = f"https://data.alpaca.markets/v1beta3/crypto/us/latest/trades?symbols={symbol}"
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req) as response:
                data = json.loads(response.read().decode('utf-8'))
                if symbol in data.get("trades", {}): return float(data["trades"][symbol]["p"])
        return None
    except Exception:
        return None 

def init_asset(symbol, market):
    if symbol not in asset_state:
        real_price = fetch_real_price(symbol, market)
        if real_price is None: return False 
        asset_state[symbol] = {
            "engine": VolatilityParticleFilter(num_particles=1000), 
            "history": generate_backfill(real_price), "candle": get_empty_candle(real_price),
            "latest_price": real_price, "est_vol": 0.0, "var_95": 0.0, "particles": [], "market": market
        }
    return True

async def stock_firehose():
    url = "wss://stream.data.alpaca.markets/v2/iex"
    for sym in WATCHLIST_STOCKS: init_asset(sym, "stocks")
    while True:
        try:
            async with websockets.connect(url) as ws:
                active_connections["stocks"] = ws
                await ws.send(json.dumps({"action": "auth", "key": os.getenv("ALPACA_API_KEY"), "secret": os.getenv("ALPACA_SECRET_KEY")}))
                await ws.recv()
                await ws.send(json.dumps({"action": "subscribe", "trades": WATCHLIST_STOCKS}))
                await ws.recv()
                while True:
                    msg = await ws.recv()
                    for event in json.loads(msg):
                        if event.get("T") == "t" and event.get("S") in asset_state:
                            asset_state[event["S"]]["latest_price"] = float(event["p"])
        except Exception:
            active_connections["stocks"] = None
            await asyncio.sleep(5)

async def crypto_firehose():
    url = "wss://stream.data.alpaca.markets/v1beta3/crypto/us"
    for sym in WATCHLIST_CRYPTO: init_asset(sym, "crypto")
    while True:
        try:
            async with websockets.connect(url) as ws:
                active_connections["crypto"] = ws
                await ws.send(json.dumps({"action": "auth", "key": os.getenv("ALPACA_API_KEY"), "secret": os.getenv("ALPACA_SECRET_KEY")}))
                await ws.recv()
                await ws.send(json.dumps({"action": "subscribe", "trades": WATCHLIST_CRYPTO}))
                await ws.recv()
                while True:
                    msg = await ws.recv()
                    for event in json.loads(msg):
                        if event.get("T") == "t" and event.get("S") in asset_state:
                            asset_state[event["S"]]["latest_price"] = float(event["p"])
        except Exception:
            active_connections["crypto"] = None
            await asyncio.sleep(5)

@app.on_event("startup")
async def start_background_tasks():
    asyncio.create_task(stock_firehose())
    asyncio.create_task(crypto_firehose())

@app.websocket("/ws/volatility")
async def volatility_stream(websocket: WebSocket):
    await websocket.accept()
    async def send_data():
        try:
            while True:
                payloads = []
                for symbol, state in asset_state.items():
                    jitter = state["latest_price"] * random.uniform(-0.00005, 0.00005)
                    sim_price = state["latest_price"] + jitter
                    
                    state["engine"].predict_step()
                    state["est_vol"], state["var_95"] = state["engine"].update_step(sim_price)
                    
                    now = int(time.time())
                    if now > state["candle"]["time"] + 60:
                        state["candle"] = get_empty_candle(sim_price)
                    else:
                        state["candle"]["high"] = max(state["candle"]["high"], sim_price)
                        state["candle"]["low"] = min(state["candle"]["low"], sim_price)
                        state["candle"]["close"] = sim_price
                        state["candle"]["value"] += random.randint(1, 10) 

                    payloads.append({
                        "symbol": symbol, "market": state["market"], "price": round(sim_price, 2),
                        "l2_book": generate_l2_book(sim_price),
                        "estimated_volatility": round(float(state["est_vol"]), 4),
                        "value_at_risk_95": round(float(state["var_95"]), 4),
                        "particle_sample": [float(p) for p in state["engine"].particles[:100]],
                        "history": state["history"], "candle": state["candle"]
                    })
                
                await websocket.send_json({"type": "batch", "data": payloads})
                await asyncio.sleep(0.5) 
        except WebSocketDisconnect:
            pass

    async def receive_commands():
        try:
            while True:
                data = await websocket.receive_json()
                if data.get("command") == "search":
                    symbol = data.get("symbol")
                    market = data.get("market", "stocks")
                    if symbol in asset_state:
                         await websocket.send_json({"type": "search_success", "symbol": symbol, "market": market})
                    else:
                        if init_asset(symbol, market):
                            ws_target = active_connections[market]
                            if ws_target: await ws_target.send(json.dumps({"action": "subscribe", "trades": [symbol]}))
                            await websocket.send_json({"type": "search_success", "symbol": symbol, "market": market})
                        else:
                            await websocket.send_json({"type": "error", "message": f"Exchange rejected '{symbol}'."})
        except WebSocketDisconnect:
            pass

    await asyncio.gather(send_data(), receive_commands())

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)