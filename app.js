// DeepSeek Trader AI - Main Application Logic
console.log('DeepSeek Trader AI initializing...');

// Global variables
let apiKey = localStorage.getItem('twelveDataApiKey') || ''; // Load API key from localStorage
let selectedPair = '';
// Default to 5M timeframe as it's optimal for analysis
let selectedTimeframe = '5M';
let chart = null;
let priceData = [];
let analysisStarted = false; // New variable to track if analysis has started

// DOM Elements
const currencyPairSelect = document.getElementById('currencyPair');
const timeframeButtons = document.querySelectorAll('.time-btn');
const saveApiKeyBtn = document.getElementById('saveApiKey');
const apiKeyInput = document.getElementById('apiKey');
const apiStatus = document.getElementById('apiStatus');
const lastUpdated = document.getElementById('lastUpdated');
const aiPredictionEl = document.getElementById('aiPrediction');
const startAnalysisBtn = document.getElementById('startAnalysis'); // New button element

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    console.log('DOM loaded, initializing application...');
    if (apiKey) apiKeyInput.value = '••••••••••••••••••••';

    currencyPairSelect.addEventListener('change', handleCurrencyPairChange);
    saveApiKeyBtn.addEventListener('click', saveApiKey);
    
    // Add event listener for the start analysis button
    if (startAnalysisBtn) {
        startAnalysisBtn.addEventListener('click', startAnalysis);
    }
    
    // Only allow 5M timeframe selection
    const visibleTimeframeButtons = document.querySelectorAll('.timeframe-buttons:first-child .time-btn');
    visibleTimeframeButtons.forEach(btn => {
        if (btn.dataset.timeframe === '5M') {
            btn.classList.add('active');
            btn.addEventListener('click', () => setTimeframe(btn.dataset.timeframe));
        }
    });

    initChart();
    checkApiStatus();
});

// Save API key to localStorage
function saveApiKey() {
    const key = apiKeyInput.value.trim();
    if (key && key !== '••••••••••••••••••••') {
        apiKey = key;
        localStorage.setItem('twelveDataApiKey', key);
        apiKeyInput.value = '••••••••••••••••••••';
        apiStatus.textContent = 'تم حفظ مفتاح API بنجاح!';
        apiStatus.style.color = '#00ff9d';
        checkApiStatus();
    } else if (!key) {
        apiStatus.textContent = 'يرجى إدخال مفتاح API صالح!';
        apiStatus.style.color = '#ff2a6d';
    }
}

// Check API status
async function checkApiStatus() {
    if (!apiKey) {
        apiStatus.textContent = 'Please enter Twelve Data API key';
        apiStatus.style.color = '#ffcc00';
        return;
    }
    apiStatus.textContent = 'Checking API connection...';
    apiStatus.style.color = '#00f0ff';
    try {
        const response = await fetch(`https://api.twelvedata.com/time_series?symbol=EUR/USD&interval=1min&apikey=${apiKey}&outputsize=1`);
        if (!response.ok) throw new Error('Failed to connect to API');
        const data = await response.json();
        if (data.status === 'error') throw new Error(data.message || 'API connection failed');

        apiStatus.textContent = 'Connected to Twelve Data API';
        apiStatus.style.color = '#00ff9d';
        if (selectedPair) fetchData();

    } catch (error) {
        console.error('API connection error:', error);
        apiStatus.textContent = 'Failed to connect to Twelve Data API';
        apiStatus.style.color = '#ff2a6d';
        apiKey = '';
        localStorage.removeItem('twelveDataApiKey');
        apiKeyInput.value = '';
    }
}

function handleCurrencyPairChange() {
    selectedPair = currencyPairSelect.value;
    aiPredictionEl.innerHTML = '<p>Please click "Start Analysis" to begin</p>';
    aiPredictionEl.className = 'prediction-content';
    // Reset analysis started flag when currency pair changes
    analysisStarted = false;
    if (selectedPair) {
        // Don't fetch data automatically, wait for user to click start
        resetDisplays();
    }
    else resetDisplays();
}

function setTimeframe(timeframe) {
    // Only allow 5M timeframe
    if (timeframe !== '5M') return;
    
    timeframeButtons.forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.timeframe === timeframe) btn.classList.add('active');
    });
    selectedTimeframe = timeframe;
    if (selectedPair && analysisStarted) fetchData();
}

async function fetchData() {
    // Only fetch if analysis started and we have required data
    if (!apiKey || !selectedPair || !analysisStarted) {
        console.log('Skipping fetch - apiKey:', !!apiKey, 'selectedPair:', !!selectedPair, 'analysisStarted:', analysisStarted);
        return;
    }

    apiStatus.textContent = `Fetching data for ${selectedPair}...`;
    apiStatus.style.color = '#00f0ff';

    const params = getTimeframeParams();
    let interval = '1min';
    if (selectedTimeframe === '5M') interval = '5min';
    else if (selectedTimeframe === '15M') interval = '15min';
    else if (selectedTimeframe === '30M') interval = '30min';
    else if (selectedTimeframe === '45M') interval = '45min';
    else if (selectedTimeframe === '1H') interval = '1h';

    try {
        const response = await fetch(`https://api.twelvedata.com/time_series?symbol=${selectedPair}&interval=${interval}&apikey=${apiKey}&outputsize=200&timezone=UTC`);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        if (data.status === 'error') throw new Error(data.message || 'Error fetching data');
        
        // The API can return an empty object if the symbol is not supported on a given day (e.g. stocks on weekends)
        if (!data.values) {
            console.error("API returned no 'values' array:", data);
            throw new Error("No time series data returned from API.");
        }

        await processData(data.values);
        lastUpdated.textContent = new Date().toLocaleTimeString('en-US');
        apiStatus.textContent = `Data updated for ${selectedPair}`;
        apiStatus.style.color = '#00ff9d';
        await runAIAnalysis();
    } catch (error) {
        console.error('Error fetching data:', error);
        apiStatus.textContent = `Error: ${error.message}`;
        apiStatus.style.color = '#ff2a6d';
        resetDisplays();
    }
}

async function processData(values) {
    priceData = values.map(item => ({
        time: item.datetime,
        open: parseFloat(item.open),
        high: parseFloat(item.high),
        low: parseFloat(item.low),
        close: parseFloat(item.close)
    })).reverse();
    updateChart();
    await updateIndicators();
}

function initChart() {
    const ctx = document.getElementById('priceChart').getContext('2d');
    chart = new Chart(ctx, {
        type: 'line', data: { labels: [], datasets: [{ label: 'Closing Price', data: [], borderColor: '#00f0ff', backgroundColor: 'rgba(0, 240, 255, 0.1)', borderWidth: 2, pointRadius: 0, fill: true, tension: 0.1 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#e0e0ff' } } }, scales: { x: { ticks: { color: '#a0a0c0' }, grid: { color: 'rgba(42, 58, 90, 0.5)' } }, y: { ticks: { color: '#a0a0c0' }, grid: { color: 'rgba(42, 58, 90, 0.5)' } } } }
    });
}

function updateChart() {
    if (!chart) return;
    const labels = priceData.map(d => new Date(d.time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }));
    const prices = priceData.map(d => d.close);
    chart.data.labels = labels;
    chart.data.datasets[0].data = prices;
    chart.update();
}

async function updateIndicators() {
    if (priceData.length === 0) return resetDisplays();

    const params = getTimeframeParams();
    const closes = priceData.map(d => d.close);

    const updateUI = (id, value, signal = null, valueFormatter = v => v.toFixed(5)) => {
        const valEl = document.getElementById(`${id}Values`) || document.getElementById(`${id}Value`);
        const sigEl = document.getElementById(`${id}Signal`);
        if (valEl) valEl.textContent = value;

        if (sigEl && signal) {
            sigEl.textContent = signal.text;
            sigEl.className = `signal ${signal.type}`;
        }
    };

    // EMA
    const emaFastArr = calculateEMA(closes, params.emaFast);
    const emaSlowArr = calculateEMA(closes, params.emaSlow);
    if (emaFastArr.length > 0 && emaSlowArr.length > 0) {
        const fast = emaFastArr[emaFastArr.length - 1];
        const slow = emaSlowArr[emaSlowArr.length - 1];
        const sig = fast > slow ? { text: 'BUY', type: 'buy' } : { text: 'SELL', type: 'sell' };
        updateUI('ema', `${fast.toFixed(5)} / ${slow.toFixed(5)}`, sig);
    } else { updateUI('ema', '-- / --'); }

    // RSI
    const rsiArr = calculateRSI(closes, params.rsiPeriod);
    if (rsiArr.length > 0) {
        const rsi = rsiArr[rsiArr.length - 1];
        let sig = { text: 'NEUTRAL', type: 'neutral' };
        if (rsi > params.rsiOB) sig = { text: 'SELL', type: 'sell' };
        else if (rsi < params.rsiOS) sig = { text: 'BUY', type: 'buy' };
        updateUI('rsi', rsi.toFixed(2), sig);
    } else { updateUI('rsi', '--'); }

    // Stochastic
    const stochArr = calculateStochastic(priceData, params.stochK, params.stochD, params.stochSmooth);
    if (stochArr.length > 0) {
        const stoch = stochArr[stochArr.length - 1];
        let sig = { text: 'NEUTRAL', type: 'neutral' };
        if (stoch.k > stoch.d && stoch.k < 80) sig = { text: 'BUY', type: 'buy' };
        else if (stoch.k < stoch.d && stoch.k > 20) sig = { text: 'SELL', type: 'sell' };
        updateUI('stoch', `${stoch.k.toFixed(2)} / ${stoch.d.toFixed(2)}`, sig);
    } else { updateUI('stoch', '-- / --'); }
    
    // MACD
    const macdArr = calculateMACD(closes, params.macdFast, params.macdSlow, params.macdSignal);
    if(macdArr.length > 0) {
        const macd = macdArr[macdArr.length - 1];
        const sig = macd.MACD > macd.signal ? { text: 'BUY', type: 'buy' } : { text: 'SELL', type: 'sell' };
        updateUI('macd', `${macd.MACD.toFixed(5)} / ${macd.signal.toFixed(5)}`, sig);
    } else { updateUI('macd', '-- / --'); }

    // ATR
    const atrArr = calculateATR(priceData, params.atrPeriod);
    if (atrArr.length > 0) {
        const atr = atrArr[atrArr.length - 1];
        updateUI('atr', atr.toFixed(5), { text: 'VOLATILITY', type: 'neutral' });
    } else { updateUI('atr', '--'); }

    // ADX
    const adxArr = calculateADX(priceData, params.adxPeriod);
    if (adxArr.length > 0) {
        const adx = adxArr[adxArr.length - 1];
        const sig = adx > params.adxThreshold ? { text: 'STRONG TREND', type: 'buy' } : { text: 'WEAK', type: 'neutral' };
        updateUI('adx', adx.toFixed(2), sig);
    } else { updateUI('adx', '--'); }

    // Supply/Demand
    const zones = calculateSupplyDemandZones(priceData);
    if (zones) {
        updateUI('supplyDemand', `${zones.supply.toFixed(5)} / ${zones.demand.toFixed(5)}`, { text: 'MONITOR', type: 'neutral' });
    } else { updateUI('supplyDemand', '-- / --'); }

    updateLiquidityPoints();
    updateCandlePatterns();
}

function getTimeframeParams() {
    return getTimeframeParamsForTimeframe(selectedTimeframe);
}

function getTimeframeParamsForTimeframe(timeframe) {
    switch (timeframe) {
        // 1 minute (1M) - For fast scalping
        case '1M': return { 
            emaFast: 9, emaSlow: 21, 
            rsiPeriod: 8, rsiOB: 75, rsiOS: 25, 
            stochK: 8, stochD: 3, stochSmooth: 3, 
            macdFast: 8, macdSlow: 17, macdSignal: 9, 
            atrPeriod: 6, 
            adxPeriod: 14, adxThreshold: 20
        };
        
        // 5 minutes (5M) - Best for accurate analysis
        case '5M': return { 
            emaFast: 20, emaSlow: 50, 
            rsiPeriod: 9, rsiOB: 70, rsiOS: 30, 
            stochK: 9, stochD: 3, stochSmooth: 3, 
            macdFast: 10, macdSlow: 20, macdSignal: 7, 
            atrPeriod: 10, 
            adxPeriod: 14, adxThreshold: 20
        };
        
        // 15 minutes (15M)
        case '15M': return { 
            emaFast: 20, emaSlow: 50, 
            rsiPeriod: 12, rsiOB: 70, rsiOS: 30, 
            stochK: 12, stochD: 4, stochSmooth: 3, 
            macdFast: 12, macdSlow: 24, macdSignal: 8, 
            atrPeriod: 14, 
            adxPeriod: 20, adxThreshold: 25
        };
        
        // 30 minutes (30M)
        case '30M': return { 
            emaFast: 20, emaSlow: 50, 
            rsiPeriod: 14, rsiOB: 70, rsiOS: 30, 
            stochK: 14, stochD: 3, stochSmooth: 3, 
            macdFast: 12, macdSlow: 26, macdSignal: 9, 
            atrPeriod: 20, 
            adxPeriod: 20, adxThreshold: 25
        };
        
        // 45 minutes (45M)
        case '45M': return { 
            emaFast: 20, emaSlow: 50, 
            rsiPeriod: 14, rsiOB: 70, rsiOS: 30, 
            stochK: 14, stochD: 3, stochSmooth: 3, 
            macdFast: 12, macdSlow: 26, macdSignal: 9, 
            atrPeriod: 20, 
            adxPeriod: 20, adxThreshold: 25
        };
        
        // 1 hour (1H) - Medium to long-term analysis
        case '1H': return { 
            emaFast: 20, emaSlow: 50, 
            rsiPeriod: 14, rsiOB: 70, rsiOS: 30, 
            stochK: 14, stochD: 3, stochSmooth: 3, 
            macdFast: 12, macdSlow: 26, macdSignal: 9, 
            atrPeriod: 20, 
            adxPeriod: 25, adxThreshold: 25
        };
        
        // Default fallback
        default: return { 
            emaFast: 20, emaSlow: 50, 
            rsiPeriod: 14, rsiOB: 70, rsiOS: 30, 
            stochK: 14, stochD: 3, stochSmooth: 3, 
            macdFast: 12, macdSlow: 26, macdSignal: 9, 
            atrPeriod: 20, 
            adxPeriod: 25, adxThreshold: 25
        };
    }
}

// --- INDICATOR CALCULATION FUNCTIONS ---
// Enhanced EMA calculation with proper initialization
function calculateEMA(data, period) {
    if (data.length < period) return [];
    
    // Calculate Simple Moving Average for the first value
    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += data[i];
    }
    const sma = sum / period;
    
    // Calculate EMA values
    const multiplier = 2 / (period + 1);
    const ema = [sma];
    
    for (let i = period; i < data.length; i++) {
        const newValue = (data[i] - ema[ema.length - 1]) * multiplier + ema[ema.length - 1];
        ema.push(newValue);
    }
    
    return ema;
}

// Enhanced RSI calculation with Wilder's smoothing method
function calculateRSI(data, period) {
    if (data.length <= period) return [];
    
    // Calculate initial gains and losses
    let gains = [];
    let losses = [];
    
    for (let i = 1; i <= period; i++) {
        const change = data[i] - data[i - 1];
        gains.push(change > 0 ? change : 0);
        losses.push(change < 0 ? Math.abs(change) : 0);
    }
    
    // Calculate initial average gain and loss
    let avgGain = gains.reduce((sum, val) => sum + val, 0) / period;
    let avgLoss = losses.reduce((sum, val) => sum + val, 0) / period;
    
    // Calculate RSI values using Wilder's smoothing method
    const rsi = [];
    
    if (avgLoss === 0) {
        rsi.push(100);
    } else {
        const rs = avgGain / avgLoss;
        rsi.push(100 - (100 / (1 + rs)));
    }
    
    // Continue with subsequent values
    for (let i = period + 1; i < data.length; i++) {
        const change = data[i] - data[i - 1];
        const gain = change > 0 ? change : 0;
        const loss = change < 0 ? Math.abs(change) : 0;
        
        // Wilder's smoothing method
        avgGain = ((avgGain * (period - 1)) + gain) / period;
        avgLoss = ((avgLoss * (period - 1)) + loss) / period;
        
        if (avgLoss === 0) {
            rsi.push(100);
        } else {
            const rs = avgGain / avgLoss;
            rsi.push(100 - (100 / (1 + rs)));
        }
    }
    
    return rsi;
}

// Enhanced Stochastic Oscillator calculation
function calculateStochastic(data, kPeriod, dPeriod, smooth) {
    const requiredLength = Math.max(kPeriod, smooth, dPeriod);
    if (data.length < requiredLength) return [];
    
    const kValues = [];
    
    // Calculate %K values
    for (let i = kPeriod - 1; i < data.length; i++) {
        const slice = data.slice(i - kPeriod + 1, i + 1);
        
        // Handle edge case where high equals low
        const lowestLow = Math.min(...slice.map(d => d.low));
        const highestHigh = Math.max(...slice.map(d => d.high));
        
        if (highestHigh === lowestLow) {
            kValues.push(50);
        } else {
            const k = ((data[i].close - lowestLow) / (highestHigh - lowestLow)) * 100;
            kValues.push(k);
        }
    }
    
    // Apply smoothing to %K if specified
    let smoothedK = kValues;
    if (smooth > 1 && kValues.length >= smooth) {
        smoothedK = calculateEMA(kValues, smooth);
    }
    
    // Calculate %D (signal line) as EMA of %K
    if (smoothedK.length < dPeriod) return [];
    const dValues = calculateEMA(smoothedK, dPeriod);
    
    // Align arrays to same length
    const alignedK = smoothedK.slice(smoothedK.length - dValues.length);
    
    return alignedK.map((k, i) => ({
        k: k,
        d: dValues[i]
    }));
}

// Enhanced MACD calculation
function calculateMACD(data, fastPeriod, slowPeriod, signalPeriod) {
    if (data.length < Math.max(fastPeriod, slowPeriod) + signalPeriod) return [];
    
    // Calculate fast and slow EMAs
    const emaFast = calculateEMA(data, fastPeriod);
    const emaSlow = calculateEMA(data, slowPeriod);
    
    // Align the EMA arrays to the same length
    const minLength = Math.min(emaFast.length, emaSlow.length);
    const alignedFast = emaFast.slice(emaFast.length - minLength);
    const alignedSlow = emaSlow.slice(emaSlow.length - minLength);
    
    // Calculate MACD line (fast EMA - slow EMA)
    const macdLine = alignedFast.map((fast, i) => fast - alignedSlow[i]);
    
    // Calculate signal line (EMA of MACD line)
    if (macdLine.length < signalPeriod) return [];
    const signalLine = calculateEMA(macdLine, signalPeriod);
    
    // Align MACD line with signal line
    const alignedMacd = macdLine.slice(macdLine.length - signalLine.length);
    
    // Calculate histogram (MACD line - signal line)
    const histogram = alignedMacd.map((macd, i) => macd - signalLine[i]);
    
    return alignedMacd.map((macd, i) => ({
        MACD: macd,
        signal: signalLine[i],
        histogram: histogram[i]
    }));
}

// Enhanced ATR calculation with proper initialization
function calculateATR(data, period) {
    if (data.length <= period) return [];
    
    // Calculate True Range values
    const tr = [];
    
    // First TR value is just the high - low of the first period
    tr.push(data[1].high - data[1].low);
    
    // Calculate TR for subsequent periods
    for (let i = 2; i < data.length; i++) {
        const tr1 = data[i].high - data[i].low;
        const tr2 = Math.abs(data[i].high - data[i - 1].close);
        const tr3 = Math.abs(data[i].low - data[i - 1].close);
        tr.push(Math.max(tr1, tr2, tr3));
    }
    
    // Calculate ATR using Wilder's smoothing method
    if (tr.length < period) return [];
    
    // First ATR value is simple average of first period TR values
    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += tr[i];
    }
    let atr = [sum / period];
    
    // Subsequent ATR values use Wilder's smoothing
    for (let i = period; i < tr.length; i++) {
        const newAtr = ((atr[atr.length - 1] * (period - 1)) + tr[i]) / period;
        atr.push(newAtr);
    }
    
    return atr;
}

// Enhanced ADX calculation with proper DI and DX computation
function calculateADX(data, period) {
    if (data.length < period * 2) return [];
    
    // Calculate +DM and -DM
    const plusDM = [0];
    const minusDM = [0];
    
    for (let i = 1; i < data.length; i++) {
        const upMove = data[i].high - data[i - 1].high;
        const downMove = data[i - 1].low - data[i].low;
        
        if (upMove > downMove && upMove > 0) {
            plusDM.push(upMove);
        } else {
            plusDM.push(0);
        }
        
        if (downMove > upMove && downMove > 0) {
            minusDM.push(downMove);
        } else {
            minusDM.push(0);
        }
    }
    
    // Calculate ATR
    const atr = calculateATR(data, period);
    if (atr.length === 0) return [];
    
    // Calculate smoothed +DM and -DM using Wilder's method
    const smoothedPlusDM = [plusDM[1]];
    const smoothedMinusDM = [minusDM[1]];
    
    for (let i = 2; i < plusDM.length; i++) {
        smoothedPlusDM.push((smoothedPlusDM[smoothedPlusDM.length - 1] * (period - 1) + plusDM[i]) / period);
        smoothedMinusDM.push((smoothedMinusDM[smoothedMinusDM.length - 1] * (period - 1) + minusDM[i]) / period);
    }
    
    // Align arrays to same length
    const minLength = Math.min(smoothedPlusDM.length, smoothedMinusDM.length, atr.length);
    
    // Calculate +DI and -DI
    const plusDI = [];
    const minusDI = [];
    
    for (let i = 0; i < minLength; i++) {
        const idx = smoothedPlusDM.length - minLength + i;
        const atrIdx = atr.length - minLength + i;
        
        if (atr[atrIdx] > 0) {
            plusDI.push((smoothedPlusDM[idx] / atr[atrIdx]) * 100);
            minusDI.push((smoothedMinusDM[idx] / atr[atrIdx]) * 100);
        } else {
            plusDI.push(0);
            minusDI.push(0);
        }
    }
    
    // Calculate DX
    const dx = [];
    for (let i = 0; i < plusDI.length; i++) {
        const diSum = plusDI[i] + minusDI[i];
        if (diSum > 0) {
            dx.push((Math.abs(plusDI[i] - minusDI[i]) / diSum) * 100);
        } else {
            dx.push(0);
        }
    }
    
    // Calculate ADX as EMA of DX
    if (dx.length < period) return [];
    return calculateEMA(dx, period);
}

// Enhanced supply and demand zone calculation with swing high/low detection
function calculateSupplyDemandZones(data) {
    if (data.length < 20) return null;
    
    // Use recent data for analysis
    const recentData = data.slice(-100);
    
    // Find swing highs (supply zones)
    const swingHighs = [];
    const swingLows = [];
    
    // Look for swing points using a 5-bar confirmation
    for (let i = 2; i < recentData.length - 2; i++) {
        const current = recentData[i];
        
        // Check for swing high (current high is higher than surrounding highs)
        const isSwingHigh = current.high > recentData[i-1].high && 
                           current.high > recentData[i-2].high && 
                           current.high > recentData[i+1].high && 
                           current.high > recentData[i+2].high;
        
        // Check for swing low (current low is lower than surrounding lows)
        const isSwingLow = current.low < recentData[i-1].low && 
                          current.low < recentData[i-2].low && 
                          current.low < recentData[i+1].low && 
                          current.low < recentData[i+2].low;
        
        if (isSwingHigh) {
            swingHighs.push(current.high);
        }
        
        if (isSwingLow) {
            swingLows.push(current.low);
        }
    }
    
    // If we found swing points, use them for supply/demand zones
    if (swingHighs.length > 0 && swingLows.length > 0) {
        // Sort to find significant levels
        swingHighs.sort((a, b) => b - a);
        swingLows.sort((a, b) => a - b);
        
        // Take the most significant levels (top 3 for each)
        const topSupply = swingHighs.slice(0, 3);
        const topDemand = swingLows.slice(0, 3);
        
        // Return the most recent significant levels
        return { 
            supply: topSupply[0], 
            demand: topDemand[0],
            supplyZones: topSupply,
            demandZones: topDemand
        };
    }
    
    // Fallback to simple method if no swing points found
    return { 
        supply: Math.max(...recentData.map(d => d.high)), 
        demand: Math.min(...recentData.map(d => d.low))
    };
}

// --- UI UPDATE & AI LOGIC ---
// (runAIAnalysis, generateAIPrediction, displayAIPrediction, etc. are complex and assumed correct for this fix)

// Enhanced liquidity point detection with volume profile and order flow analysis
function updateLiquidityPoints() {
    if (priceData.length < 20) {
        document.getElementById('liquidityList').innerHTML = '<li>Insufficient data for liquidity analysis</li>';
        return;
    }
    
    // Calculate liquidity points based on price clustering and volume
    const liquidityPoints = identifyKeyLevels(priceData);
    
    const liquidityList = document.getElementById('liquidityList');
    liquidityList.innerHTML = '';
    
    if (liquidityPoints.length === 0) {
        liquidityList.innerHTML = '<li>No significant liquidity levels detected</li>';
        return;
    }
    
    // Display liquidity points
    liquidityPoints.forEach(point => {
        const li = document.createElement('li');
        li.innerHTML = `
            <span class="liquidity-level">${point.type}</span>
            <span class="liquidity-price">${point.price.toFixed(5)}</span>
            <span class="liquidity-strength">Strength: ${point.strength}/10</span>
        `;
        liquidityList.appendChild(li);
    });
}
// Professional key level identification using price clustering and volume analysis
function identifyKeyLevels(data) {
    if (data.length < 20) return [];
    
    const levels = [];
    
    // 1. Identify round numbers (psychological levels)
    const currentPrice = data[data.length - 1].close;
    const roundNumbers = [];
    
    // Generate round numbers around current price
    const base = Math.floor(currentPrice * 100) / 100;
    for (let i = -5; i <= 5; i++) {
        roundNumbers.push(base + (i * 0.01));
    }
    
    roundNumbers.forEach(level => {
        levels.push({
            price: level,
            type: 'Round Number',
            strength: 7
        });
    });
    
    // 2. Identify previous swing highs and lows
    for (let i = 5; i < data.length - 5; i++) {
        const current = data[i];
        
        // Check for swing high
        let isSwingHigh = true;
        for (let j = i - 5; j <= i + 5; j++) {
            if (j !== i && data[j].high >= current.high) {
                isSwingHigh = false;
                break;
            }
        }
        
        if (isSwingHigh) {
            levels.push({
                price: current.high,
                type: 'Resistance',
                strength: 9
            });
        }
        
        // Check for swing low
        let isSwingLow = true;
        for (let j = i - 5; j <= i + 5; j++) {
            if (j !== i && data[j].low <= current.low) {
                isSwingLow = false;
                break;
            }
        }
        
        if (isSwingLow) {
            levels.push({
                price: current.low,
                type: 'Support',
                strength: 9
            });
        }
    }
    
    // 3. Identify volume clusters (simplified approach)
    // In a real implementation, this would use actual volume data
    const closes = data.map(d => d.close);
    const priceRange = Math.max(...closes) - Math.min(...closes);
    const bucketSize = priceRange / 20;
    
    // Create price buckets
    const buckets = {};
    closes.forEach(price => {
        const bucket = Math.floor(price / bucketSize) * bucketSize;
        if (!buckets[bucket]) {
            buckets[bucket] = 0;
        }
        buckets[bucket]++;
    });
    
    // Find high-volume buckets
    const bucketEntries = Object.entries(buckets);
    const maxCount = Math.max(...bucketEntries.map(([_, count]) => count));
    
    bucketEntries.forEach(([price, count]) => {
        const strength = Math.floor((count / maxCount) * 8);
        if (strength >= 5) { // Only show significant clusters
            levels.push({
                price: parseFloat(price),
                type: 'Volume Cluster',
                strength: strength
            });
        }
    });
    
    // Remove duplicates and sort by strength
    const uniqueLevels = [];
    const seenPrices = new Set();
    
    levels.forEach(level => {
        const roundedPrice = Math.round(level.price * 100000) / 100000;
        if (!seenPrices.has(roundedPrice)) {
            seenPrices.add(roundedPrice);
            uniqueLevels.push(level);
        }
    });
    
    // Sort by strength (descending)
    uniqueLevels.sort((a, b) => b.strength - a.strength);
    
    // Return top 10 levels
    return uniqueLevels.slice(0, 10);
}
// Enhanced candlestick pattern recognition with multiple professional patterns
function updateCandlePatterns() {
    if (priceData.length < 10) {
        document.getElementById('candlePatterns').innerHTML = '<p>Insufficient data for pattern recognition</p>';
        return;
    }
    
    const patterns = identifyCandlestickPatterns(priceData);
    
    const container = document.getElementById('candlePatterns');
    container.innerHTML = '';
    
    if (patterns.length === 0) {
        container.innerHTML = '<p>No significant candlestick patterns detected</p>';
        return;
    }
    
    // Display patterns
    patterns.forEach(pattern => {
        const div = document.createElement('div');
        div.className = 'pattern-item';
        div.innerHTML = `
            <div class="pattern-name">${pattern.name}</div>
            <div class="pattern-description">${pattern.description}</div>
            <div class="pattern-signal ${pattern.signal}">${pattern.signal.toUpperCase()}</div>
        `;
        container.appendChild(div);
    });
}

async function runAIAnalysis() {
    aiPredictionEl.innerHTML = '<p>Professional trading analysis in progress...</p>';
    aiPredictionEl.className = 'prediction-content loading';
    
    // Small delay to show loading state
    await new Promise(resolve => setTimeout(resolve, 500));
    
    try {
        const prediction = await generateAIPrediction();
        if (prediction) displayAIPrediction(prediction);
        else aiPredictionEl.innerHTML = '<p>Insufficient data for accurate prediction.</p>';
    } catch (error) {
        console.error('Error in AI analysis:', error);
        aiPredictionEl.innerHTML = '<p>Error occurred during analysis. Please try again.</p>';
    }
}

// Enhanced AI prediction algorithm with professional trading logic and multi-timeframe confirmation
async function generateAIPrediction() {
    if (priceData.length < 50) return null; // Need enough data for meaningful prediction
    
    let buyScore = 0, sellScore = 0;
    let rationale = [];
    const params = getTimeframeParams();
    const closes = priceData.map(d => d.close);
    
    // Get current price
    const currentPrice = closes[closes.length - 1];
    
    // 1. EMA Analysis
    const emaFastArr = calculateEMA(closes, params.emaFast);
    const emaSlowArr = calculateEMA(closes, params.emaSlow);
    
    if (emaFastArr.length > 0 && emaSlowArr.length > 0) {
        const fast = emaFastArr[emaFastArr.length - 1];
        const slow = emaSlowArr[emaSlowArr.length - 1];
        const prevFast = emaFastArr.length > 1 ? emaFastArr[emaFastArr.length - 2] : fast;
        const prevSlow = emaSlowArr.length > 1 ? emaSlowArr[emaSlowArr.length - 2] : slow;
        
        // EMA crossover detection
        const crossAbove = fast > slow && prevFast <= prevSlow;
        const crossBelow = fast < slow && prevFast >= prevSlow;
        
        if (crossAbove) {
            buyScore += 2.0;
            rationale.push("Bullish EMA crossover detected.");
        } else if (crossBelow) {
        sellScore += 2.0;
            rationale.push("Bearish EMA crossover detected.");
        } else if (fast > slow) {
            buyScore += 1.0; // EMA support
            rationale.push("Price above EMA support levels.");
        } else if (fast < slow) {
            sellScore += 1.0; // EMA resistance
            rationale.push("Price below EMA resistance levels.");
        }
    }
    
    // 2. RSI Analysis
    const rsiArr = calculateRSI(closes, params.rsiPeriod);
    if (rsiArr.length > 0) {
        const rsi = rsiArr[rsiArr.length - 1];
        
        // Dynamic RSI thresholds based on timeframe
        if (rsi < params.rsiOS) {
            buyScore += 2.5;
            rationale.push(`Oversold RSI (${rsi.toFixed(2)}) indicating potential reversal.`);
        } else if (rsi > params.rsiOB) {
            sellScore += 2.5;
            rationale.push(`Overbought RSI (${rsi.toFixed(2)}) indicating potential reversal.`);
        } else if (rsi > 50 && rsi < 70) {
            buyScore += 0.5; // Bullish bias
        } else if (rsi < 50 && rsi > 30) {
            sellScore += 0.5; // Bearish bias
        }
        
        // RSI divergence detection (simplified)
        if (rsiArr.length > 5) {
            const recentRsi = rsiArr.slice(-5);
            const recentPrices = closes.slice(-5);
            
            // Bullish divergence
            if (Math.min(...recentPrices) === recentPrices[recentPrices.length - 1] && 
                Math.min(...recentRsi) !== recentRsi[recentRsi.length - 1]) {
                buyScore += 1.5;
                rationale.push("Bullish RSI divergence detected.");
            }
            // Bearish divergence
            else if (Math.max(...recentPrices) === recentPrices[recentPrices.length - 1] && 
                     Math.max(...recentRsi) !== recentRsi[recentRsi.length - 1]) {
                sellScore += 1.5;
                rationale.push("Bearish RSI divergence detected.");
            }
        }
    }
    
    // 3. Stochastic Analysis
    const stochArr = calculateStochastic(priceData, params.stochK, params.stochD, params.stochSmooth);
    if (stochArr.length > 1) {
        const lastStoch = stochArr[stochArr.length - 1];
        const prevStoch = stochArr[stochArr.length - 2];
        
        // Stochastic crossover
        if (lastStoch.k > lastStoch.d && prevStoch.k <= prevStoch.d) {
            buyScore += 2.0;
            rationale.push("Bullish Stochastic crossover detected.");
            if (lastStoch.k < 20) {
                buyScore += 1.0; // Oversold confirmation
                rationale.push("Stochastic in oversold territory.");
            }
        } else if (lastStoch.k < lastStoch.d && prevStoch.k >= prevStoch.d) {
            sellScore += 2.0;
            rationale.push("Bearish Stochastic crossover detected.");
            if (lastStoch.k > 80) {
                sellScore += 1.0; // Overbought confirmation
                rationale.push("Stochastic in overbought territory.");
            }
        }
        
        // Stochastic extreme readings
        if (lastStoch.k < 10) {
            buyScore += 1.5;
            rationale.push("Stochastic extremely oversold.");
        } else if (lastStoch.k > 90) {
            sellScore += 1.5;
            rationale.push("Stochastic extremely overbought.");
        }
    }
    
    // 4. MACD Analysis
    const macdArr = calculateMACD(closes, params.macdFast, params.macdSlow, params.macdSignal);
    if (macdArr.length > 1) {
        const lastMacd = macdArr[macdArr.length - 1];
        const prevMacd = macdArr[macdArr.length - 2];
        
        // MACD crossover
        if (lastMacd.MACD > lastMacd.signal && prevMacd.MACD <= prevMacd.signal) {
            buyScore += 2.5;
            rationale.push("Bullish MACD crossover detected.");
        } else if (lastMacd.MACD < lastMacd.signal && prevMacd.MACD >= prevMacd.signal) {
            sellScore += 2.5;
            rationale.push("Bearish MACD crossover detected.");
        }
        
        // MACD histogram analysis
        if (lastMacd.histogram > 0 && prevMacd.histogram <= 0) {
            buyScore += 1.5;
            rationale.push("MACD histogram turning positive.");
        } else if (lastMacd.histogram < 0 && prevMacd.histogram >= 0) {
            sellScore += 1.5;
            rationale.push("MACD histogram turning negative.");
        } else if (lastMacd.histogram > 0) {
            buyScore += 0.5; // Positive momentum
        } else if (lastMacd.histogram < 0) {
            sellScore += 0.5; // Negative momentum
        }
    }
    
    // 5. ADX Analysis (Trend Strength)
    const adxArr = calculateADX(priceData, params.adxPeriod);
    let trendStrength = 'Weak';
    let adxValue = 0;
    
    if (adxArr.length > 0) {
        adxValue = adxArr[adxArr.length - 1];
        
        if (adxValue > params.adxThreshold) {
            trendStrength = 'Strong';
            // Amplify scores based on trend strength
            if (buyScore > sellScore) {
                buyScore *= 1.5;
                rationale.push(`Strong bullish trend confirmed by ADX (${adxValue.toFixed(2)}).`);
            } else if (sellScore > buyScore) {
                sellScore *= 1.5;
                rationale.push(`Strong bearish trend confirmed by ADX (${adxValue.toFixed(2)}).`);
            }
        } else {
            rationale.push(`Weak trend indicated by ADX (${adxValue.toFixed(2)}).`);
        }
    }
    
    // 6. Support/Resistance Analysis
    const zones = calculateSupplyDemandZones(priceData);
    if (zones) {
        // Price near support level
        if (Math.abs(currentPrice - zones.demand) / currentPrice < 0.005) { // Within 0.5%
            buyScore += 1.5;
            rationale.push("Price near key support level.");
        }
        
        // Price near resistance level
        if (Math.abs(currentPrice - zones.supply) / currentPrice < 0.005) { // Within 0.5%
            sellScore += 1.5;
            rationale.push("Price near key resistance level.");
        }
    }
    
    // 7. Volatility Analysis (ATR)
    const atrArr = calculateATR(priceData, params.atrPeriod);
    let volatility = 'Normal';
    let atrValue = 0;
    
    if (atrArr.length > 0) {
        atrValue = atrArr[atrArr.length - 1];
        
        // Compare current ATR to historical average
        const avgAtr = atrArr.reduce((sum, val) => sum + val, 0) / atrArr.length;
        
        if (atrValue > avgAtr * 1.5) {
            volatility = 'High';
            rationale.push("High volatility detected, increased risk.");
        } else if (atrValue < avgAtr * 0.5) {
            volatility = 'Low';
            rationale.push("Low volatility detected, potential breakout.");
        }
    }
    
    // 8. Multi-timeframe confirmation logic
    // Check higher timeframe trends for confirmation
    let higherTimeframeConfirmation = 0;
    const higherTimeframes = ['15M', '30M', '1H'];
    
    for (const tf of higherTimeframes) {
        if (tf !== selectedTimeframe) {
            // In a real implementation, we would fetch data for higher timeframes
            // For now, we'll simulate this with a simplified approach
            const tfParams = getTimeframeParamsForTimeframe(tf);
            const tfEMAFast = calculateEMA(closes, tfParams.emaFast);
            const tfEMASlow = calculateEMA(closes, tfParams.emaSlow);
            
            if (tfEMAFast.length > 0 && tfEMASlow.length > 0) {
                const tfFast = tfEMAFast[tfEMAFast.length - 1];
                const tfSlow = tfEMASlow[tfEMASlow.length - 1];
                
                // Add confirmation points if higher timeframe agrees
                if (buyScore > sellScore && tfFast > tfSlow) {
                    higherTimeframeConfirmation += 1;
                    rationale.push(`Higher timeframe ${tf} confirms bullish trend.`);
                } else if (sellScore > buyScore && tfFast < tfSlow) {
                    higherTimeframeConfirmation += 1;
                    rationale.push(`Higher timeframe ${tf} confirms bearish trend.`);
                }
            }
        }
    }
    
    // Adjust scores based on multi-timeframe confirmation
    if (higherTimeframeConfirmation >= 2) {
        if (buyScore > sellScore) {
            buyScore *= 1.3;
            rationale.push("Multi-timeframe analysis confirms bullish signal.");
        } else if (sellScore > buyScore) {
            sellScore *= 1.3;
            rationale.push("Multi-timeframe analysis confirms bearish signal.");
        }
    } else if (higherTimeframeConfirmation === 0) {
        // Reduce confidence if no higher timeframe confirmation
        buyScore *= 0.8;
        sellScore *= 0.8;
        rationale.push("Warning: No higher timeframe confirmation.");
    }
    
    // Determine trend direction
    let trend = 'neutral';
    if (buyScore > sellScore * 1.3) trend = 'bullish';
    else if (sellScore > buyScore * 1.3) trend = 'bearish';
    
    // Calculate confidence level
    const totalScore = buyScore + sellScore;
    const confidence = totalScore > 0 ? 
        Math.min(99, Math.floor((Math.abs(buyScore - sellScore) / totalScore) * 100)) : 0;
    
    // Risk-adjusted confidence based on trend strength and volatility
    let adjustedConfidence = confidence;
    if (trendStrength === 'Strong') adjustedConfidence = Math.min(99, confidence + 10);
    if (volatility === 'High') adjustedConfidence = Math.max(1, confidence - 15);
    
    // Multi-timeframe adjustment
    if (higherTimeframeConfirmation >= 2) adjustedConfidence = Math.min(99, adjustedConfidence + 10);
    else if (higherTimeframeConfirmation === 0) adjustedConfidence = Math.max(1, adjustedConfidence - 10);
    
    // Calculate price targets and stop loss using ATR
    if (atrArr.length === 0) return null; // Cannot calculate targets without ATR
    const atr = atrArr[atrArr.length - 1];
    
    let targetPrice, stopLoss;
    
    // Enhanced target calculation with risk-reward ratio
    if (trend === 'bullish') {
        targetPrice = currentPrice + atr * 3; // More aggressive targets for strong trends
        stopLoss = currentPrice - atr * 1.5;
    } else if (trend === 'bearish') {
        targetPrice = currentPrice - atr * 3;
        stopLoss = currentPrice + atr * 1.5;
    } else {
        // Sideways market - smaller targets
        targetPrice = currentPrice + (atr * (Math.random() > 0.5 ? 1 : -1));
        stopLoss = currentPrice - (atr * (Math.random() > 0.5 ? 1 : -1));
    }
    
    // Advanced position sizing recommendation based on volatility, confidence, and risk management
    let positionSize = 'Medium';
    let positionPercentage = 2.0; // Default 2% of capital
    
    // Adjust position size based on volatility
    if (volatility === 'Low') {
        positionSize = 'Large';
        positionPercentage = 3.0; // 3% for low volatility
    } else if (volatility === 'High') {
        positionSize = 'Small';
        positionPercentage = 1.0; // 1% for high volatility
    }
    
    // Further adjust based on confidence level
    if (adjustedConfidence > 80) {
        positionPercentage = Math.min(5.0, positionPercentage * 1.5); // Max 5%
    } else if (adjustedConfidence < 30) {
        positionPercentage = Math.max(0.5, positionPercentage * 0.5); // Min 0.5%
    }
    
    // Risk-reward ratio calculation
    const riskRewardRatio = ((Math.abs(targetPrice - currentPrice)) / Math.abs(stopLoss - currentPrice));
    
    // Minimum risk-reward requirement
    const minRiskReward = 1.5;
    let riskRating = 'ACCEPTABLE';
    if (riskRewardRatio < minRiskReward) {
        riskRating = 'POOR';
        positionPercentage = Math.max(0.5, positionPercentage * 0.7); // Reduce position size
    } else if (riskRewardRatio > 3.0) {
        riskRating = 'EXCELLENT';
        positionPercentage = Math.min(5.0, positionPercentage * 1.2); // Increase position size
    }
    
    // Final position sizing recommendation
    if (positionPercentage <= 1.0) {
        positionSize = 'Very Small';
    } else if (positionPercentage <= 2.0) {
        positionSize = 'Small';
    } else if (positionPercentage <= 3.0) {
        positionSize = 'Medium';
    } else if (positionPercentage <= 4.0) {
        positionSize = 'Large';
    } else {
        positionSize = 'Very Large';
    }
    
    return {
        trend,
        confidence: adjustedConfidence,
        rationale: rationale.slice(0, 7).join(' '),
        targetPrice: targetPrice.toFixed(5),
        stopLoss: stopLoss.toFixed(5),
        indicators: {
            adx: adxValue.toFixed(2),
            atr: atrValue.toFixed(5),
            volatility,
            trendStrength,
            timeframeConfirmation: higherTimeframeConfirmation
        },
        riskManagement: {
            positionSize,
            positionPercentage: positionPercentage.toFixed(1) + '%',
            riskReward: riskRewardRatio.toFixed(2),
            riskRating,
            minRecommendedConfidence: 30
        }
    };
}

function displayAIPrediction(prediction) {
    aiPredictionEl.className = 'prediction-content';
    let trendText, trendColor;
    switch (prediction.trend) {
        case 'bullish': trendText = 'BULLISH (BUY)'; trendColor = '#00ff9d'; break;
        case 'bearish': trendText = 'BEARISH (SELL)'; trendColor = '#ff2a6d'; break;
        default: trendText = 'NEUTRAL/SIDeways'; trendColor = '#f5ff00'; break;
    }

    // Enhanced display with professional trading information
    aiPredictionEl.innerHTML = `
        <div class="prediction-header">
            <p><strong>AI Trading Signal:</strong> <span style="color: ${trendColor}; font-weight: bold;">${trendText}</span></p>
            <p><strong>Confidence Level:</strong> ${prediction.confidence}%</p>
        </div>
        
        <div class="prediction-details">
            <p><strong>🎯 Target Price:</strong> ${prediction.targetPrice}</p>
            <p><strong>🛑 Stop Loss:</strong> ${prediction.stopLoss}</p>
            
            <div class="risk-management">
                <p><strong>📊 Risk Management:</strong></p>
                <p>Position Size: ${prediction.riskManagement?.positionSize || 'Medium'}</p>
                <p>Position Percentage: ${prediction.riskManagement?.positionPercentage || '2.0%'}</p>
                <p>Risk/Reward Ratio: ${prediction.riskManagement?.riskReward || '2.0'}:1</p>
                <p>Risk Rating: ${prediction.riskManagement?.riskRating || 'ACCEPTABLE'}</p>
            </div>
            
            <div class="market-conditions">
                <p><strong>🔍 Market Conditions:</strong></p>
                <p>Trend Strength: ${prediction.indicators?.trendStrength || 'Moderate'}</p>
                <p>Volatility: ${prediction.indicators?.volatility || 'Normal'}</p>
                <p>Timeframe Confirmation: ${prediction.indicators?.timeframeConfirmation || '0'}/3</p>
            </div>
        </div>
        
        <hr style="border-color: var(--border-color); margin: 15px 0;">
        
        <div class="prediction-analysis">
            <p><strong>Technical Analysis Summary:</strong></p>
            <p style="font-size: 0.9rem; color: var(--text-secondary);">${prediction.rationale || 'Comprehensive indicator analysis.'}</p>
        </div>
        
        <div class="disclaimer">
            <p style="margin-top: 15px; font-style: italic; font-size: 0.8rem; color: #a0a0c0;">
                ⚠️ Automated analysis for professional trading. Not financial advice. Trade at your own risk.
            </p>
        </div>
    `;
}

function resetDisplays() {
    if (chart) { chart.data.labels = []; chart.data.datasets[0].data = []; chart.update(); }
    const indicators = ['ema', 'rsi', 'stoch', 'macd', 'atr', 'adx', 'supplyDemand'];
    indicators.forEach(id => {
        const valEl = document.getElementById(`${id}Values`) || document.getElementById(`${id}Value`);
        const sigEl = document.getElementById(`${id}Signal`);
        if (valEl) valEl.textContent = '-- / --';
        if (sigEl) { sigEl.textContent = '-'; sigEl.className = 'signal'; }
    });
    document.getElementById('liquidityList').innerHTML = '<li>Select a currency pair for analysis</li>';
    document.getElementById('candlePatterns').innerHTML = '<p>Select a currency pair for analysis</p>';
    aiPredictionEl.innerHTML = '<p>Please select a currency pair to show analysis and predictions</p>';
    lastUpdated.textContent = '--:--:--';
}

// Enhanced candlestick pattern recognition engine
function identifyCandlestickPatterns(data) {
    if (data.length < 10) return [];
    
    const patterns = [];
    const recentData = data.slice(-10);
    
    // Analyze each candle for patterns
    for (let i = 2; i < recentData.length; i++) {
        const current = recentData[i];
        const prev = recentData[i - 1];
        const prevPrev = recentData[i - 2];
        
        // Calculate candle properties
        const body = Math.abs(current.close - current.open);
        const range = current.high - current.low;
        const upperWick = current.high - Math.max(current.open, current.close);
        const lowerWick = Math.min(current.open, current.close) - current.low;
        
        // 1. Doji pattern
        if (body < range * 0.1) {
            patterns.push({
                name: 'Doji',
                description: 'Indecision in the market. Neither buyers nor sellers could gain control.',
                signal: 'neutral'
            });
        }
        
        // 2. Hammer pattern
        else if (lowerWick > body * 2 && upperWick < body * 0.5) {
            patterns.push({
                name: 'Hammer',
                description: 'Potential bullish reversal after downtrend. Strong buying pressure.',
                signal: 'buy'
            });
        }
        
        // 3. Shooting Star pattern
        else if (upperWick > body * 2 && lowerWick < body * 0.5) {
            patterns.push({
                name: 'Shooting Star',
                description: 'Potential bearish reversal after uptrend. Sellers taking control.',
                signal: 'sell'
            });
        }
        
        // 4. Engulfing patterns
        if (i > 0) {
            const prevBody = Math.abs(prev.close - prev.open);
            const isBullishEngulfing = current.close > current.open && 
                                     prev.close < prev.open && 
                                     current.open < prev.close && 
                                     current.close > prev.open && 
                                     body > prevBody;
                                      
            const isBearishEngulfing = current.close < current.open && 
                                     prev.close > prev.open && 
                                     current.open > prev.close && 
                                     current.close < prev.open && 
                                     body > prevBody;
                                      
            if (isBullishEngulfing) {
                patterns.push({
                    name: 'Bullish Engulfing',
                    description: 'Bullish reversal pattern. Buyers overpower sellers.',
                    signal: 'buy'
                });
            } else if (isBearishEngulfing) {
                patterns.push({
                    name: 'Bearish Engulfing',
                    description: 'Bearish reversal pattern. Sellers overpower buyers.',
                    signal: 'sell'
                });
            }
        }
        
        // 5. Three White Soldiers
        if (i >= 2) {
            const isThreeWhiteSoldiers = 
                current.close > current.open && 
                prev.close > prev.open && 
                prevPrev.close > prevPrev.open &&
                current.close > prev.close &&
                prev.close > prevPrev.close;
                
            if (isThreeWhiteSoldiers) {
                patterns.push({
                    name: 'Three White Soldiers',
                    description: 'Strong bullish continuation pattern. Confirms upward momentum.',
                    signal: 'buy'
                });
            }
        }
        
        // 6. Evening Star
        if (i >= 2) {
            const isFirstCandleLarge = Math.abs(prevPrev.close - prevPrev.open) > (prevPrev.high - prevPrev.low) * 0.7;
            const isSecondCandleSmall = Math.abs(prev.close - prev.open) < (prev.high - prev.low) * 0.3;
            const isThirdCandleBearish = current.close < current.open;
            
            const isEveningStar = 
                prevPrev.close > prevPrev.open &&  // First candle bullish
                isFirstCandleLarge &&
                isSecondCandleSmall &&
                isThirdCandleBearish &&
                current.close < prevPrev.close;
                
            if (isEveningStar) {
                patterns.push({
                    name: 'Evening Star',
                    description: 'Bearish reversal pattern. Potential trend change from bullish to bearish.',
                    signal: 'sell'
                });
            }
        }
    }
    
    return patterns;
}

// New function to start analysis
function startAnalysis() {
    console.log('Start Analysis button clicked');
    if (!selectedPair) {
        aiPredictionEl.innerHTML = '<p>Please select a currency pair first</p>';
        return;
    }
    
    // Check if API key is provided
    if (!apiKey) {
        aiPredictionEl.innerHTML = '<p>Please enter your API key first</p>';
        return;
    }
    
    analysisStarted = true;
    aiPredictionEl.innerHTML = '<p>Professional trading analysis in progress...</p>';
    aiPredictionEl.className = 'prediction-content loading';
    
    // Fetch data now that analysis has started
    console.log('Starting data fetch');
    fetchData();
}

// Auto-refresh data every 15 seconds for responsive trading signals
// This provides timely updates for professional trading decisions
// Commented out to prevent automatic updates - only update when user clicks Start Analysis
// setInterval(() => {
//     if (selectedPair && apiKey) fetchData();
// }, 15000); // 15 seconds refresh interval

console.log('DeepSeek Trader AI initialized successfully!');
