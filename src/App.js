import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine,
  PieChart, Pie, Cell, Legend, Sector
} from "recharts";

/* ═══════════════════════════════════════
   로컬스토리지
═══════════════════════════════════════ */
const LS_KEY = "nh_pf_v4";
const lsSave = (d) => { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch {} };
const lsLoad = () => { try { const r = localStorage.getItem(LS_KEY); return r ? JSON.parse(r) : null; } catch { return null; } };

/* ═══════════════════════════════════════
   샘플 데이터
═══════════════════════════════════════ */
const SAMPLE = [
  { id:1, name:"삼성전자",    ticker:"005930", currentPrice:74500,
    trades:[{date:"2024-08-01",type:"buy",qty:30,price:72000},{date:"2024-10-15",type:"buy",qty:20,price:62000},{date:"2025-01-10",type:"sell",qty:10,price:68000}],
    priceHistory:[{date:"10월",price:63500},{date:"11월",price:65000},{date:"12월",price:66800},{date:"1월",price:68200},{date:"2월",price:71000},{date:"3월",price:74500}] },
  { id:2, name:"SK하이닉스",  ticker:"000660", currentPrice:195000,
    trades:[{date:"2024-09-05",type:"buy",qty:15,price:165000},{date:"2025-01-20",type:"buy",qty:5,price:180000}],
    priceHistory:[{date:"10월",price:170000},{date:"11월",price:175000},{date:"12월",price:178000},{date:"1월",price:182000},{date:"2월",price:189000},{date:"3월",price:195000}] },
  { id:3, name:"현대차",      ticker:"005380", currentPrice:258000,
    trades:[{date:"2024-07-20",type:"buy",qty:20,price:235000},{date:"2024-11-01",type:"sell",qty:5,price:248000}],
    priceHistory:[{date:"10월",price:242000},{date:"11월",price:248000},{date:"12월",price:245000},{date:"1월",price:251000},{date:"2월",price:254000},{date:"3월",price:258000}] },
  { id:4, name:"NAVER",       ticker:"035420", currentPrice:198000,
    trades:[{date:"2024-06-15",type:"buy",qty:10,price:220000},{date:"2024-09-20",type:"buy",qty:5,price:205000}],
    priceHistory:[{date:"10월",price:208000},{date:"11월",price:205000},{date:"12월",price:202000},{date:"1월",price:200000},{date:"2월",price:197000},{date:"3월",price:198000}] },
  { id:5, name:"LG에너지솔루션",ticker:"373220",currentPrice:410000,
    trades:[{date:"2024-08-10",type:"buy",qty:8,price:390000},{date:"2025-02-01",type:"buy",qty:2,price:405000}],
    priceHistory:[{date:"10월",price:388000},{date:"11월",price:392000},{date:"12월",price:398000},{date:"1월",price:403000},{date:"2월",price:407000},{date:"3월",price:410000}] },
];

/* ═══════════════════════════════════════
   계산 헬퍼
═══════════════════════════════════════ */
function calc(stock) {
  let qty = 0, cost = 0;
  for (const t of stock.trades) {
    if (t.type === "buy") { cost += t.qty * t.price; qty += t.qty; }
    else { cost -= (cost / qty) * t.qty; qty -= t.qty; }
  }
  const avgPrice = qty > 0 ? cost / qty : 0;
  const value = stock.currentPrice * qty;
  const profit = value - cost;
  const ret = cost > 0 ? (profit / cost) * 100 : 0;
  return { qty, avgPrice, cost, value, profit, ret };
}
function buildHistory(stocks, n) {
  const dates = stocks[0]?.priceHistory.map(h => h.date).slice(-n) || [];
  return dates.map(date => {
    let total = 0;
    for (const s of stocks) {
      const ph = s.priceHistory.find(h => h.date === date);
      total += (ph ? ph.price : s.currentPrice) * calc(s).qty;
    }
    return { date, value: total };
  });
}
const fmt  = (n) => Math.round(n).toLocaleString("ko-KR");
const fmtW = (n) => { const a=Math.abs(n); if(a>=100000000) return (n/100000000).toFixed(1)+"억"; if(a>=10000) return Math.round(n/10000)+"만"; return fmt(n); };

/* ═══════════════════════════════════════
   파이차트 – 활성 섹터
═══════════════════════════════════════ */
const renderActiveShape = (props) => {
  const { cx,cy,innerRadius,outerRadius,startAngle,endAngle,fill,payload,percent,value } = props;
  return (
    <g>
      <text x={cx} y={cy-16} textAnchor="middle" fill="#F0F2FF" fontSize={15} fontWeight={700}>{payload.name}</text>
      <text x={cx} y={cy+8}  textAnchor="middle" fill="#FFD300" fontSize={14} fontWeight={700}>₩{fmtW(value)}</text>
      <text x={cx} y={cy+28} textAnchor="middle" fill="#556070" fontSize={12}>{(percent*100).toFixed(1)}%</text>
      <Sector cx={cx} cy={cy} innerRadius={innerRadius} outerRadius={outerRadius+10} startAngle={startAngle} endAngle={endAngle} fill={fill} />
      <Sector cx={cx} cy={cy} innerRadius={innerRadius-4} outerRadius={innerRadius-1} startAngle={startAngle} endAngle={endAngle} fill={fill} />
    </g>
  );
};

/* ═══════════════════════════════════════
   색상
═══════════════════════════════════════ */
const PIE_COLORS = ["#FFD300","#34D399","#60A5FA","#F87171","#A78BFA","#FB923C","#38BDF8","#4ADE80"];
const hue = (id) => (id*53)%360;

/* ═══════════════════════════════════════
   AI 분석 프롬프트 → Claude API 호출
═══════════════════════════════════════ */
async function callAI(prompt, portfolioContext) {
  const systemPrompt = `당신은 한국 주식 전문 투자 분석가입니다. 사용자의 포트폴리오 데이터를 바탕으로 투자 판단을 도와줍니다.

현재 포트폴리오:
${portfolioContext}

분석 시 다음 항목을 포함해 주세요 (질문에 관련된 것만):
- 📊 매수/매도 판단 (현재가 기준 기술적 분석)
- 🎯 지지선/저항선 및 추천 매수·매도가
- 💎 텐배거(10배 상승) 가능성 평가
- 🚀 룰브레이커 요소 (업계 판도를 바꿀 혁신성)
- ⚡ 리스크 요인
- 📅 투자 시계열 추천

답변은 실용적이고 구체적으로, 한국어로, 마크다운 형식 없이 이모지와 섹션 구분을 활용해 모바일 화면에 적합하게 작성하세요. 투자 조언은 참고용이며 최종 판단은 사용자에게 있음을 간단히 언급하세요.`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: systemPrompt,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await response.json();
  return data.content?.map(b => b.text || "").join("") || "응답을 받지 못했습니다.";
}

/* ═══════════════════════════════════════
   툴팁
═══════════════════════════════════════ */
const CTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:"rgba(6,9,15,.97)", border:"1px solid rgba(255,211,0,.3)", borderRadius:8, padding:"8px 12px", fontSize:12 }}>
      <div style={{ color:"#556", fontSize:10, marginBottom:2 }}>{label}</div>
      <div style={{ color:"#FFD300", fontWeight:700 }}>₩{fmt(payload[0].value)}</div>
    </div>
  );
};

/* ═══════════════════════════════════════
   빠른 질문 버튼 목록
═══════════════════════════════════════ */
const QUICK_Q = [
  "전체 포트폴리오 종합 진단해줘",
  "지금 당장 매도할 종목 있어?",
  "추가 매수 추천 종목은?",
  "텐배거 가능성 있는 종목 찾아줘",
  "룰브레이커 종목 분석해줘",
  "리스크 가장 높은 종목은?",
];

const TABS = ["홈","비중","AI분석","종목관리","API"];
const TAB_ICONS = ["📊","🥧","🤖","✏️","🔌"];
const RANGE = [{label:"1M",n:2},{label:"3M",n:3},{label:"6M",n:6}];
const SORT  = [{key:"value",label:"평가액순"},{key:"return",label:"수익률순"},{key:"profit",label:"손익순"},{key:"name",label:"가나다순"}];

/* ═══════════════════════════════════════
   MAIN APP
═══════════════════════════════════════ */
export default function App() {
  const [stocks,   setStocks]   = useState(() => lsLoad() || SAMPLE);
  const [tab,      setTab]      = useState(0);
  const [sortKey,  setSortKey]  = useState("value");
  const [range,    setRange]    = useState(2);
  const [openId,   setOpenId]   = useState(null);
  const [stockRng, setStockRng] = useState(2);
  const [activeIdx,setActiveIdx]= useState(0);

  // AI 분석
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiMsgs,   setAiMsgs]   = useState([]);
  const [aiLoading,setAiLoading]= useState(false);
  const chatEndRef = useRef(null);

  // 종목 모달
  const [stockModal, setStockModal] = useState(null);
  const [tradeModal, setTradeModal] = useState(null);
  const [form,  setForm]  = useState({ name:"", ticker:"", currentPrice:"" });
  const [tForm, setTForm] = useState({ date:"", type:"buy", qty:"", price:"" });

  const persist = useCallback((next) => { setStocks(next); lsSave(next); }, []);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior:"smooth" }); }, [aiMsgs]);

  /* 포트폴리오 계산 */
  const pfData = useMemo(() => {
    const items = stocks.map(s => ({ ...s, _c: calc(s) }));
    let v=0, c=0;
    for (const s of items) { v += s._c.value; c += s._c.cost; }
    return { items, totalValue:v, totalCost:c, profit:v-c, ret: c>0?(v-c)/c*100:0 };
  }, [stocks]);

  const sorted = useMemo(() => {
    const arr = [...pfData.items];
    if (sortKey==="name")   arr.sort((a,b)=>a.name.localeCompare(b.name,"ko"));
    if (sortKey==="value")  arr.sort((a,b)=>b._c.value-a._c.value);
    if (sortKey==="return") arr.sort((a,b)=>b._c.ret-a._c.ret);
    if (sortKey==="profit") arr.sort((a,b)=>b._c.profit-a._c.profit);
    return arr;
  }, [pfData, sortKey]);

  const history  = useMemo(()=>buildHistory(stocks,range),[stocks,range]);
  const pieData  = useMemo(()=>pfData.items.filter(s=>s._c.value>0).map(s=>({ name:s.name, value:s._c.value })),[pfData]);

  /* AI 포트폴리오 컨텍스트 생성 */
  const portfolioContext = useMemo(() => {
    return pfData.items.map(s => {
      const c = s._c;
      return `• ${s.name}(${s.ticker||"-"}): 현재가 ₩${fmt(s.currentPrice)}, 보유 ${c.qty}주, 평균단가 ₩${fmt(c.avgPrice)}, 평가액 ₩${fmt(c.value)}, 수익률 ${c.ret.toFixed(2)}%`;
    }).join("\n") + `\n총 평가액: ₩${fmt(pfData.totalValue)}, 총 수익률: ${pfData.ret.toFixed(2)}%`;
  }, [pfData]);

  const sendAI = async (promptText) => {
    const q = (promptText || aiPrompt).trim();
    if (!q || aiLoading) return;
    setAiPrompt("");
    setAiMsgs(prev => [...prev, { role:"user", text:q }]);
    setAiLoading(true);
    try {
      const answer = await callAI(q, portfolioContext);
      setAiMsgs(prev => [...prev, { role:"ai", text:answer }]);
    } catch(e) {
      setAiMsgs(prev => [...prev, { role:"ai", text:"⚠️ 오류가 발생했습니다. 잠시 후 다시 시도해주세요." }]);
    }
    setAiLoading(false);
  };

  /* 종목 CRUD */
  const saveStock = () => {
    if (!form.name || !form.currentPrice) return;
    if (stockModal==="add") {
      persist([...stocks, { id:Date.now(), name:form.name, ticker:form.ticker, currentPrice:+form.currentPrice, trades:[], priceHistory:[] }]);
    } else {
      persist(stocks.map(s => s.id===stockModal.id ? {...s, name:form.name, ticker:form.ticker, currentPrice:+form.currentPrice} : s));
    }
    setStockModal(null);
  };
  const delStock = (id) => { if(window.confirm("삭제할까요?")) persist(stocks.filter(s=>s.id!==id)); };
  const saveTrade = () => {
    if (!tForm.date||!tForm.qty||!tForm.price) return;
    persist(stocks.map(s => s.id===tradeModal ? {...s, trades:[...s.trades,{date:tForm.date,type:tForm.type,qty:+tForm.qty,price:+tForm.price}]} : s));
    setTradeModal(null);
  };
  const delTrade = (sid, idx) => persist(stocks.map(s => s.id===sid ? {...s, trades:s.trades.filter((_,i)=>i!==idx)} : s));

  /* 스타일 */
  const C = { bg:"#06090F", card:"#0C1018", border:"rgba(255,211,0,.12)", accent:"#FFD300", text:"#DDE0EE", muted:"#4A5568", green:"#34D399", red:"#F87171" };
  const inp = { background:"#080C18", border:"1px solid rgba(255,211,0,.2)", borderRadius:10, color:C.text, padding:"11px 13px", fontSize:14, outline:"none", width:"100%", fontFamily:"inherit", WebkitAppearance:"none" };
  const sel = { ...inp, cursor:"pointer" };
  const btnY = { background:C.accent, color:"#06090F", border:"none", borderRadius:10, padding:"12px 20px", fontSize:14, fontWeight:700, cursor:"pointer", fontFamily:"inherit" };
  const btnG = { background:"rgba(255,211,0,.08)", color:C.accent, border:"1px solid rgba(255,211,0,.2)", borderRadius:8, padding:"7px 14px", fontSize:12, cursor:"pointer", fontFamily:"inherit" };
  const btnR = { background:"rgba(248,113,113,.08)", color:C.red, border:"1px solid rgba(248,113,113,.2)", borderRadius:8, padding:"5px 10px", fontSize:11, cursor:"pointer" };

  return (
    <div style={{ background:C.bg, minHeight:"100dvh", color:C.text, fontFamily:"'Noto Sans KR','Apple SD Gothic Neo',sans-serif", paddingBottom:"calc(72px + env(safe-area-inset-bottom))" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;700&family=Bebas+Neue&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;}
        ::-webkit-scrollbar{display:none;}
        input:focus,select:focus{border-color:rgba(255,211,0,.5)!important;}
        textarea:focus{border-color:rgba(255,211,0,.5)!important;outline:none;}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
        @keyframes slideIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
        @keyframes spin{to{transform:rotate(360deg)}}
        .fade{animation:fadeUp .2s ease}
        .slide{animation:slideIn .15s ease}
        .ripple:active{opacity:.75;transform:scale(.98);transition:all .1s}
        input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none}
        .ai-bubble p{margin:0 0 8px 0;line-height:1.7;}
        .ai-bubble p:last-child{margin:0;}
      `}</style>

      {/* ── HEADER ── */}
      <div style={{ background:"rgba(6,9,15,.95)", backdropFilter:"blur(16px)", WebkitBackdropFilter:"blur(16px)", borderBottom:`1px solid ${C.border}`, padding:"env(safe-area-inset-top) 20px 0", position:"sticky", top:0, zIndex:100 }}>

        {/* AI 프롬프트 바 (항상 표시) */}
        <div style={{ paddingTop:14, paddingBottom:10 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
            <div style={{ background:C.accent, borderRadius:7, width:28, height:28, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
              <span style={{ fontSize:11, fontWeight:900, color:"#06090F" }}>NH</span>
            </div>
            <span style={{ fontSize:15, fontWeight:700, letterSpacing:-.5 }}>포트폴리오 트래커</span>
            <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:5 }}>
              <span style={{ width:6, height:6, borderRadius:"50%", background:C.green, display:"inline-block" }} />
              <span style={{ fontSize:10, color:C.green }}>AI ON</span>
            </div>
          </div>
          {/* 프롬프트 입력 */}
          <div style={{ display:"flex", gap:8, alignItems:"flex-end" }}>
            <div style={{ flex:1, background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,211,0,.18)", borderRadius:12, padding:"9px 13px", display:"flex", alignItems:"center", gap:8 }}>
              <span style={{ fontSize:14 }}>🤖</span>
              <input
                value={aiPrompt}
                onChange={e=>setAiPrompt(e.target.value)}
                onKeyDown={e=>{ if(e.key==="Enter"){ sendAI(); setTab(2); }}}
                placeholder="종목 분석, 매수·매도 타이밍 물어보기..."
                style={{ background:"none", border:"none", color:C.text, fontSize:13, outline:"none", flex:1, fontFamily:"inherit" }}
              />
            </div>
            <button
              onClick={()=>{ sendAI(); setTab(2); }}
              disabled={aiLoading||!aiPrompt.trim()}
              style={{ ...btnY, padding:"9px 14px", borderRadius:12, opacity:(!aiPrompt.trim()||aiLoading)?.5:1, flexShrink:0 }}
            >
              {aiLoading ? "⏳" : "→"}
            </button>
          </div>
        </div>
      </div>

      {/* ── CONTENT ── */}
      <div style={{ padding:"0 16px" }}>

        {/* ══════ TAB 0: 홈 ══════ */}
        {tab===0 && (
          <div className="fade">
            {/* 총자산 카드 */}
            <div style={{ background:"linear-gradient(135deg,#0F1628,#090E1E)", border:`1px solid rgba(255,211,0,.22)`, borderRadius:20, padding:"22px 20px", marginTop:14, marginBottom:12, position:"relative", overflow:"hidden" }}>
              <div style={{ position:"absolute", top:-50, right:-50, width:160, height:160, background:"radial-gradient(circle,rgba(255,211,0,.07),transparent 70%)", borderRadius:"50%", pointerEvents:"none" }} />
              <div style={{ fontSize:10, color:C.muted, letterSpacing:1.8, textTransform:"uppercase", marginBottom:8 }}>총 평가금액</div>
              <div style={{ fontSize:34, fontWeight:700, fontFamily:"'Bebas Neue',monospace", letterSpacing:2, color:"#F0F2FF", marginBottom:10 }}>₩{fmt(pfData.totalValue)}</div>
              <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
                <span style={{ color:pfData.profit>=0?C.green:C.red, fontSize:14, fontWeight:600 }}>
                  {pfData.profit>=0?"▲":"▼"} ₩{fmt(Math.abs(pfData.profit))}
                </span>
                <span style={{ fontSize:12, padding:"3px 10px", borderRadius:20, background:pfData.profit>=0?"rgba(52,211,153,.12)":"rgba(248,113,113,.12)", color:pfData.profit>=0?C.green:C.red }}>
                  {pfData.ret>=0?"+":""}{pfData.ret.toFixed(2)}%
                </span>
              </div>
              <div style={{ display:"flex", gap:24 }}>
                {[["매입금액",`₩${fmt(pfData.totalCost)}`],["종목수",`${stocks.length}종목`]].map(([l,v])=>(
                  <div key={l}><div style={{ fontSize:10, color:"#334", marginBottom:2 }}>{l}</div><div style={{ fontSize:12, color:"#778" }}>{v}</div></div>
                ))}
              </div>
            </div>

            {/* 전체 추이 차트 */}
            <div style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:16, padding:"14px 12px 10px", marginBottom:12 }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
                <span style={{ fontSize:12, color:C.muted, fontWeight:500 }}>전체 자산 추이</span>
                <div style={{ display:"flex", gap:4 }}>
                  {RANGE.map(r=>(
                    <button key={r.label} onClick={()=>setRange(r.n)} style={{ padding:"3px 11px", fontSize:11, borderRadius:20, border:"none", cursor:"pointer", background:range===r.n?C.accent:"rgba(255,255,255,.06)", color:range===r.n?"#06090F":C.muted, fontWeight:range===r.n?700:400 }}>{r.label}</button>
                  ))}
                </div>
              </div>
              <ResponsiveContainer width="100%" height={130}>
                <AreaChart data={history} margin={{ top:4, right:4, left:-24, bottom:0 }}>
                  <defs>
                    <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#FFD300" stopOpacity={0.25}/>
                      <stop offset="95%" stopColor="#FFD300" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="2 4" stroke="rgba(255,255,255,.03)"/>
                  <XAxis dataKey="date" tick={{ fill:"#445", fontSize:9 }} axisLine={false} tickLine={false}/>
                  <YAxis tick={{ fill:"#445", fontSize:9 }} axisLine={false} tickLine={false} tickFormatter={v=>fmtW(v)}/>
                  <Tooltip content={<CTip/>}/>
                  <Area type="monotone" dataKey="value" stroke="#FFD300" strokeWidth={2} fill="url(#pg)" dot={false} activeDot={{ r:4, fill:"#FFD300", stroke:"#06090F", strokeWidth:2 }}/>
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* 정렬 */}
            <div style={{ display:"flex", gap:5, marginBottom:10, overflowX:"auto", paddingBottom:2 }}>
              {SORT.map(o=>(
                <button key={o.key} onClick={()=>setSortKey(o.key)} style={{ padding:"6px 14px", fontSize:11, borderRadius:20, border:"none", cursor:"pointer", flexShrink:0, background:sortKey===o.key?C.accent:"rgba(255,255,255,.06)", color:sortKey===o.key?"#06090F":C.muted, fontWeight:sortKey===o.key?700:400 }}>{o.label}</button>
              ))}
            </div>

            {/* 종목 카드 */}
            {sorted.map(stock=>{
              const c=stock._c;
              const pct=pfData.totalValue>0?(c.value/pfData.totalValue)*100:0;
              const isOpen=openId===stock.id;
              const h=hue(stock.id);
              const stockHistory=stock.priceHistory.slice(-stockRng);
              return (
                <div key={stock.id} style={{ marginBottom:8 }}>
                  <div className="ripple" onClick={()=>setOpenId(isOpen?null:stock.id)}
                    style={{ background:isOpen?"rgba(255,211,0,.07)":"rgba(255,255,255,.025)", border:`1px solid ${isOpen?"rgba(255,211,0,.3)":C.border}`, borderRadius:isOpen?"14px 14px 0 0":14, padding:"13px 14px", cursor:"pointer", transition:"all .15s" }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                      <div style={{ display:"flex", gap:10, alignItems:"center" }}>
                        <div style={{ width:38, height:38, borderRadius:10, background:`hsl(${h},45%,14%)`, border:`1px solid hsl(${h},55%,24%)`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:700, color:`hsl(${h},70%,65%)`, flexShrink:0 }}>
                          {stock.name.slice(0,2)}
                        </div>
                        <div>
                          <div style={{ fontSize:15, fontWeight:600, marginBottom:2 }}>{stock.name}</div>
                          <div style={{ fontSize:10, color:C.muted }}>{c.qty}주 · 평균 ₩{fmt(c.avgPrice)}</div>
                        </div>
                      </div>
                      <div style={{ textAlign:"right" }}>
                        <div style={{ fontSize:15, fontWeight:700, marginBottom:3 }}>₩{fmt(c.value)}</div>
                        <div style={{ fontSize:12, fontWeight:500, color:c.ret>=0?C.green:C.red }}>
                          {c.ret>=0?"+":""}{c.ret.toFixed(2)}%
                          <span style={{ fontSize:10, opacity:.65, marginLeft:4 }}>({c.profit>=0?"+":""}₩{fmt(c.profit)})</span>
                        </div>
                      </div>
                    </div>
                    <div style={{ marginTop:10 }}>
                      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                        <span style={{ fontSize:9, color:"#334" }}>비중</span>
                        <span style={{ fontSize:9, color:"#445" }}>{pct.toFixed(1)}%</span>
                      </div>
                      <div style={{ height:3, background:"rgba(255,255,255,.05)", borderRadius:3 }}>
                        <div style={{ height:"100%", width:`${pct}%`, background:`hsl(${h},70%,55%)`, borderRadius:3, transition:"width .4s" }}/>
                      </div>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="slide" style={{ background:"#080D1A", border:`1px solid rgba(255,211,0,.18)`, borderTop:"none", borderRadius:"0 0 14px 14px", padding:"14px" }}>
                      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:6, marginBottom:12 }}>
                        {[["현재가",`₩${fmt(stock.currentPrice)}`,C.text],["평가금액",`₩${fmtW(c.value)}`,C.text],["수익률",`${c.ret>=0?"+":""}${c.ret.toFixed(2)}%`,c.ret>=0?C.green:C.red],["매입금액",`₩${fmtW(c.cost)}`,"#88a"],["보유수량",`${c.qty}주`,"#88a"],["평균단가",`₩${fmt(c.avgPrice)}`,"#88a"]].map(([l,v,col])=>(
                          <div key={l} style={{ background:"#0A0E1A", borderRadius:9, padding:"9px 8px", textAlign:"center" }}>
                            <div style={{ fontSize:9, color:"#445", marginBottom:3 }}>{l}</div>
                            <div style={{ fontSize:12, fontWeight:600, color:col }}>{v}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
                        <span style={{ fontSize:10, color:C.muted }}>주가 추이</span>
                        <div style={{ display:"flex", gap:3 }}>
                          {RANGE.map(r=>(
                            <button key={r.label} onClick={e=>{e.stopPropagation();setStockRng(r.n);}} style={{ padding:"2px 9px", fontSize:10, borderRadius:20, border:"none", cursor:"pointer", background:stockRng===r.n?C.accent:"rgba(255,255,255,.06)", color:stockRng===r.n?"#06090F":C.muted, fontWeight:stockRng===r.n?700:400 }}>{r.label}</button>
                          ))}
                        </div>
                      </div>
                      {stockHistory.length>1?(
                        <ResponsiveContainer width="100%" height={120}>
                          <AreaChart data={stockHistory} margin={{ top:2, right:4, left:-24, bottom:0 }}>
                            <defs>
                              <linearGradient id={`sg${stock.id}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%"  stopColor={`hsl(${h},70%,55%)`} stopOpacity={0.28}/>
                                <stop offset="95%" stopColor={`hsl(${h},70%,55%)`} stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="2 4" stroke="rgba(255,255,255,.03)"/>
                            <XAxis dataKey="date" tick={{ fill:"#445", fontSize:9 }} axisLine={false} tickLine={false}/>
                            <YAxis tick={{ fill:"#445", fontSize:9 }} axisLine={false} tickLine={false} tickFormatter={v=>fmtW(v)}/>
                            <Tooltip content={<CTip/>}/>
                            <ReferenceLine y={c.avgPrice} stroke="rgba(255,211,0,.4)" strokeDasharray="4 3" label={{ value:"평균", fill:"#FFD300", fontSize:9, position:"insideTopLeft" }}/>
                            <Area type="monotone" dataKey="price" stroke={`hsl(${h},70%,55%)`} strokeWidth={2} fill={`url(#sg${stock.id})`} dot={false} activeDot={{ r:3 }}/>
                          </AreaChart>
                        </ResponsiveContainer>
                      ):(
                        <div style={{ height:60, display:"flex", alignItems:"center", justifyContent:"center", color:C.muted, fontSize:12 }}>가격 이력 없음</div>
                      )}

                      {/* AI 빠른 분석 버튼 */}
                      <button
                        onClick={e=>{ e.stopPropagation(); const q=`${stock.name} 종목 분석해줘. 현재가 ₩${fmt(stock.currentPrice)}, 평균단가 ₩${fmt(c.avgPrice)}, 수익률 ${c.ret.toFixed(2)}%`; setAiPrompt(q); sendAI(q); setTab(2); }}
                        style={{ ...btnG, width:"100%", textAlign:"center", marginTop:10, padding:"10px" }}
                      >🤖 이 종목 AI 분석 →</button>

                      {/* 매매내역 */}
                      <div style={{ marginTop:12 }}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
                          <span style={{ fontSize:11, color:C.muted }}>매매내역</span>
                          <button style={btnG} onClick={e=>{e.stopPropagation();setTForm({date:"",type:"buy",qty:"",price:""});setTradeModal(stock.id);}}>+ 추가</button>
                        </div>
                        {stock.trades.length===0
                          ?<div style={{ color:C.muted, fontSize:12, textAlign:"center", padding:"12px 0" }}>매매내역 없음</div>
                          :[...stock.trades].reverse().map((t,i)=>(
                            <div key={i} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 10px", background:"rgba(255,255,255,.03)", borderRadius:8, marginBottom:5 }}>
                              <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                                <span style={{ fontSize:10, padding:"2px 8px", borderRadius:10, background:t.type==="buy"?"rgba(52,211,153,.12)":"rgba(248,113,113,.12)", color:t.type==="buy"?C.green:C.red, fontWeight:700 }}>{t.type==="buy"?"매수":"매도"}</span>
                                <div>
                                  <div style={{ fontSize:11, color:C.muted }}>{t.date}</div>
                                  <div style={{ fontSize:12 }}>{t.qty}주 · ₩{fmt(t.price)}</div>
                                </div>
                              </div>
                              <button style={btnR} onClick={e=>{e.stopPropagation();delTrade(stock.id,stock.trades.length-1-i);}}>삭제</button>
                            </div>
                          ))
                        }
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ══════ TAB 1: 비중 (파이차트) ══════ */}
        {tab===1 && (
          <div className="fade" style={{ marginTop:16 }}>
            <div style={{ fontSize:16, fontWeight:700, marginBottom:4 }}>종목별 비중</div>
            <div style={{ fontSize:12, color:C.muted, marginBottom:16 }}>총 평가액 ₩{fmt(pfData.totalValue)}</div>

            {/* 파이 차트 */}
            <div style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:18, padding:"20px 10px 14px" }}>
              <PieChart width={320} height={280} style={{ margin:"0 auto" }}>
                <Pie
                  activeIndex={activeIdx}
                  activeShape={renderActiveShape}
                  data={pieData}
                  cx={155} cy={130}
                  innerRadius={72} outerRadius={108}
                  dataKey="value"
                  onMouseEnter={(_,i)=>setActiveIdx(i)}
                  onClick={(_,i)=>setActiveIdx(i)}
                  strokeWidth={0}
                >
                  {pieData.map((_,i)=>(
                    <Cell key={i} fill={PIE_COLORS[i%PIE_COLORS.length]}/>
                  ))}
                </Pie>
              </PieChart>
            </div>

            {/* 범례 + 상세 리스트 */}
            <div style={{ marginTop:12, display:"flex", flexDirection:"column", gap:8 }}>
              {pfData.items.filter(s=>s._c.value>0).sort((a,b)=>b._c.value-a._c.value).map((s,i)=>{
                const pct=pfData.totalValue>0?(s._c.value/pfData.totalValue)*100:0;
                const color=PIE_COLORS[i%PIE_COLORS.length];
                const isActive=pieData.findIndex(p=>p.name===s.name)===activeIdx;
                return (
                  <div key={s.id}
                    onClick={()=>setActiveIdx(pieData.findIndex(p=>p.name===s.name))}
                    style={{ background:isActive?"rgba(255,211,0,.07)":"rgba(255,255,255,.025)", border:`1px solid ${isActive?color+"55":C.border}`, borderRadius:12, padding:"12px 14px", cursor:"pointer", transition:"all .15s" }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                      <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                        <div style={{ width:10, height:10, borderRadius:3, background:color, flexShrink:0 }}/>
                        <div>
                          <div style={{ fontSize:14, fontWeight:600 }}>{s.name}</div>
                          <div style={{ fontSize:10, color:C.muted, marginTop:1 }}>{s._c.qty}주 · ₩{fmt(s.currentPrice)}</div>
                        </div>
                      </div>
                      <div style={{ textAlign:"right" }}>
                        <div style={{ fontSize:15, fontWeight:700, color:color }}>{pct.toFixed(1)}%</div>
                        <div style={{ fontSize:11, color:C.muted }}>₩{fmt(s._c.value)}</div>
                      </div>
                    </div>
                    {/* 바 */}
                    <div style={{ marginTop:8, height:3, background:"rgba(255,255,255,.05)", borderRadius:3 }}>
                      <div style={{ height:"100%", width:`${pct}%`, background:color, borderRadius:3, transition:"width .5s" }}/>
                    </div>
                    {/* 수익률 */}
                    <div style={{ display:"flex", gap:16, marginTop:8 }}>
                      <span style={{ fontSize:11, color:s._c.ret>=0?C.green:C.red }}>
                        {s._c.ret>=0?"+":""}{s._c.ret.toFixed(2)}%
                      </span>
                      <span style={{ fontSize:11, color:C.muted }}>
                        {s._c.profit>=0?"+":""}₩{fmt(s._c.profit)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 집중도 경고 */}
            {pfData.items.some(s=>pfData.totalValue>0&&(s._c.value/pfData.totalValue)>0.4) && (
              <div style={{ background:"rgba(248,113,113,.07)", border:"1px solid rgba(248,113,113,.2)", borderRadius:12, padding:"12px 14px", marginTop:10 }}>
                <div style={{ fontSize:12, color:C.red, fontWeight:600, marginBottom:4 }}>⚠️ 집중도 경고</div>
                <div style={{ fontSize:12, color:"#778", lineHeight:1.6 }}>특정 종목 비중이 40%를 초과합니다. 분산 투자를 고려하세요.</div>
              </div>
            )}
          </div>
        )}

        {/* ══════ TAB 2: AI 분석 ══════ */}
        {tab===2 && (
          <div className="fade" style={{ marginTop:16 }}>
            {/* 헤더 */}
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:"rgba(255,211,0,.12)", border:"1px solid rgba(255,211,0,.3)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:18 }}>🤖</div>
              <div>
                <div style={{ fontSize:15, fontWeight:700 }}>AI 투자 분석</div>
                <div style={{ fontSize:11, color:C.muted }}>포트폴리오 기반 실시간 투자 판단</div>
              </div>
            </div>

            {/* 빠른 질문 버튼 */}
            <div style={{ display:"flex", gap:6, overflowX:"auto", paddingBottom:8, marginBottom:12 }}>
              {QUICK_Q.map(q=>(
                <button key={q} onClick={()=>{ sendAI(q); }} style={{ flexShrink:0, background:"rgba(255,211,0,.07)", border:"1px solid rgba(255,211,0,.18)", borderRadius:20, padding:"7px 13px", fontSize:11, color:C.accent, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap" }}>{q}</button>
              ))}
            </div>

            {/* 채팅 영역 */}
            <div style={{ minHeight:200 }}>
              {aiMsgs.length===0 && (
                <div style={{ background:"rgba(255,255,255,.03)", border:`1px solid ${C.border}`, borderRadius:14, padding:"20px 16px", textAlign:"center" }}>
                  <div style={{ fontSize:28, marginBottom:10 }}>📈</div>
                  <div style={{ fontSize:14, fontWeight:600, marginBottom:6 }}>투자 AI 어시스턴트</div>
                  <div style={{ fontSize:12, color:C.muted, lineHeight:1.7 }}>
                    위 프롬프트 바 또는 빠른 질문 버튼으로<br/>
                    매수·매도 판단, 지지선, 텐배거, 룰브레이커 분석을 받아보세요.
                  </div>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginTop:14 }}>
                    {[["🎯","지지선·저항선","추천 매수·매도가"],["💎","텐배거","10배 상승 가능성"],["🚀","룰브레이커","업계 판도변화 분석"],["⚡","리스크","포트폴리오 위험도"]].map(([ic,t,d])=>(
                      <div key={t} style={{ background:"rgba(255,255,255,.025)", borderRadius:10, padding:"10px 10px", textAlign:"left" }}>
                        <div style={{ fontSize:18, marginBottom:4 }}>{ic}</div>
                        <div style={{ fontSize:12, fontWeight:600 }}>{t}</div>
                        <div style={{ fontSize:10, color:C.muted, marginTop:2 }}>{d}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {aiMsgs.map((msg,i)=>(
                <div key={i} style={{ marginBottom:12, display:"flex", flexDirection:"column", alignItems:msg.role==="user"?"flex-end":"flex-start" }}>
                  {msg.role==="user"?(
                    <div style={{ background:"rgba(255,211,0,.12)", border:"1px solid rgba(255,211,0,.25)", borderRadius:"14px 14px 2px 14px", padding:"10px 14px", maxWidth:"82%", fontSize:13, color:C.text, lineHeight:1.6 }}>
                      {msg.text}
                    </div>
                  ):(
                    <div style={{ maxWidth:"96%" }}>
                      <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:5 }}>
                        <span style={{ fontSize:14 }}>🤖</span>
                        <span style={{ fontSize:10, color:C.muted }}>AI 분석</span>
                      </div>
                      <div className="ai-bubble" style={{ background:"rgba(255,255,255,.04)", border:`1px solid ${C.border}`, borderRadius:"2px 14px 14px 14px", padding:"12px 14px", fontSize:13, color:C.text, lineHeight:1.8, whiteSpace:"pre-wrap" }}>
                        {msg.text}
                      </div>
                      <div style={{ fontSize:10, color:"#334", marginTop:6, padding:"0 4px" }}>⚠️ 투자 참고용 · 최종 판단은 본인에게 있습니다</div>
                    </div>
                  )}
                </div>
              ))}

              {aiLoading && (
                <div style={{ display:"flex", alignItems:"center", gap:8, padding:"10px 4px" }}>
                  <span style={{ fontSize:14 }}>🤖</span>
                  <div style={{ display:"flex", gap:4 }}>
                    {[0,1,2].map(i=>(
                      <div key={i} style={{ width:7, height:7, borderRadius:"50%", background:C.accent, animation:"pulse 1.2s ease infinite", animationDelay:`${i*0.2}s` }}/>
                    ))}
                  </div>
                  <span style={{ fontSize:11, color:C.muted }}>분석 중...</span>
                </div>
              )}
              <div ref={chatEndRef}/>
            </div>

            {/* 대화 초기화 */}
            {aiMsgs.length>0 && (
              <button onClick={()=>setAiMsgs([])} style={{ ...btnR, width:"100%", textAlign:"center", padding:"10px", marginTop:8 }}>대화 초기화</button>
            )}
          </div>
        )}

        {/* ══════ TAB 3: 종목관리 ══════ */}
        {tab===3 && (
          <div className="fade" style={{ marginTop:16 }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
              <span style={{ fontSize:16, fontWeight:700 }}>보유 종목</span>
              <button style={btnY} onClick={()=>{setForm({name:"",ticker:"",currentPrice:""});setStockModal("add");}}>+ 종목 추가</button>
            </div>
            {stocks.map(s=>{
              const c=calc(s);
              return (
                <div key={s.id} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:14, padding:"14px", marginBottom:10 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:10 }}>
                    <div>
                      <div style={{ fontSize:15, fontWeight:600 }}>{s.name}</div>
                      <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>{s.ticker||"코드없음"} · {c.qty}주 · ₩{fmt(s.currentPrice)}</div>
                    </div>
                    <div style={{ display:"flex", gap:6 }}>
                      <button style={btnG} onClick={()=>{setForm({name:s.name,ticker:s.ticker,currentPrice:s.currentPrice});setStockModal(s);}}>편집</button>
                      <button style={btnR} onClick={()=>delStock(s.id)}>삭제</button>
                    </div>
                  </div>
                  <div style={{ display:"flex", gap:16 }}>
                    <div style={{ fontSize:12 }}>평가액 <span style={{ color:C.accent, fontWeight:600 }}>₩{fmt(c.value)}</span></div>
                    <div style={{ fontSize:12 }}>수익률 <span style={{ color:c.ret>=0?C.green:C.red, fontWeight:600 }}>{c.ret>=0?"+":""}{c.ret.toFixed(2)}%</span></div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ══════ TAB 4: API 안내 ══════ */}
        {tab===4 && (
          <div className="fade" style={{ marginTop:16 }}>
            <div style={{ fontSize:16, fontWeight:700, marginBottom:4 }}>NH투자증권 API 연동</div>
            <div style={{ fontSize:12, color:C.muted, marginBottom:16, lineHeight:1.6 }}>실제 잔고 자동 연동을 위한 설정 안내</div>
            {[
              { step:"01", title:"QV Open API 신청", desc:"nhqv.com → 고객지원 → Open API 신청\nHTS 계좌 필요 (영업일 1~2일)", warn:false },
              { step:"02", title:"App Key / Secret 발급", desc:"승인 후 개발자 센터에서 발급", warn:false },
              { step:"03", title:"⚠️ CORS 제한", desc:"브라우저에서 직접 NH API 호출 불가.\nNode.js 또는 Python 프록시 서버 필요", warn:true },
              { step:"04", title:"토큰 발급", code:`POST https://openapi.nhqv.com/oauth2/token\n{ grant_type, appkey, secretkey }`, warn:false },
              { step:"05", title:"잔고 조회", code:`GET /stock/accountBalance\nHeaders: Authorization: Bearer {token}`, warn:false },
            ].map(item=>(
              <div key={item.step} style={{ background:item.warn?"rgba(248,113,113,.06)":C.card, border:`1px solid ${item.warn?"rgba(248,113,113,.2)":C.border}`, borderRadius:12, padding:"13px 14px", marginBottom:8 }}>
                <div style={{ display:"flex", gap:10 }}>
                  <span style={{ fontSize:9, fontWeight:800, padding:"2px 7px", borderRadius:6, background:item.warn?"rgba(248,113,113,.2)":"rgba(255,211,0,.15)", color:item.warn?C.red:C.accent, flexShrink:0, alignSelf:"flex-start", marginTop:2 }}>{item.step}</span>
                  <div style={{ flex:1 }}>
                    <div style={{ fontSize:13, fontWeight:600, marginBottom:5, color:item.warn?C.red:C.text }}>{item.title}</div>
                    {item.desc&&<div style={{ fontSize:12, color:"#667", lineHeight:1.7, whiteSpace:"pre-line" }}>{item.desc}</div>}
                    {item.code&&<pre style={{ fontSize:11, color:"#99b", background:"#050810", borderRadius:8, padding:"10px 12px", marginTop:6, overflowX:"auto", lineHeight:1.7, border:"1px solid rgba(255,255,255,.05)" }}>{item.code}</pre>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── 하단 탭바 ── */}
      <div style={{ position:"fixed", bottom:0, left:0, right:0, background:"rgba(6,9,15,.97)", backdropFilter:"blur(20px)", WebkitBackdropFilter:"blur(20px)", borderTop:`1px solid ${C.border}`, display:"flex", paddingBottom:"env(safe-area-inset-bottom)", zIndex:100 }}>
        {TABS.map((t,i)=>(
          <button key={t} onClick={()=>setTab(i)} style={{ flex:1, background:"none", border:"none", cursor:"pointer", padding:"10px 0", display:"flex", flexDirection:"column", alignItems:"center", gap:3 }}>
            <span style={{ fontSize:18 }}>{TAB_ICONS[i]}</span>
            <span style={{ fontSize:10, fontWeight:tab===i?700:400, color:tab===i?C.accent:C.muted }}>{t}</span>
          </button>
        ))}
      </div>

      {/* ── 종목 추가/편집 모달 ── */}
      {stockModal && (
        <div onClick={()=>setStockModal(null)} style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.75)", zIndex:200, display:"flex", alignItems:"flex-end", backdropFilter:"blur(4px)", WebkitBackdropFilter:"blur(4px)" }}>
          <div className="slide" onClick={e=>e.stopPropagation()} style={{ background:"#0D1220", borderRadius:"20px 20px 0 0", border:`1px solid rgba(255,211,0,.2)`, padding:"24px 20px calc(24px + env(safe-area-inset-bottom))", width:"100%" }}>
            <div style={{ width:36, height:4, background:"#2a3040", borderRadius:2, margin:"0 auto 20px" }}/>
            <div style={{ fontSize:17, fontWeight:700, marginBottom:18 }}>{stockModal==="add"?"종목 추가":"종목 편집"}</div>
            <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>종목명 *</div><input style={inp} placeholder="예: 삼성전자" value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))}/></div>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>종목코드</div><input style={inp} placeholder="예: 005930" value={form.ticker} onChange={e=>setForm(f=>({...f,ticker:e.target.value}))}/></div>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>현재가 (원) *</div><input style={inp} type="number" inputMode="numeric" placeholder="예: 74500" value={form.currentPrice} onChange={e=>setForm(f=>({...f,currentPrice:e.target.value}))}/></div>
            </div>
            <div style={{ display:"flex", gap:10, marginTop:20 }}>
              <button style={{ ...btnG, flex:1, padding:"13px" }} onClick={()=>setStockModal(null)}>취소</button>
              <button style={{ ...btnY, flex:2 }} onClick={saveStock}>저장</button>
            </div>
          </div>
        </div>
      )}

      {/* ── 매매내역 모달 ── */}
      {tradeModal && (
        <div onClick={()=>setTradeModal(null)} style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.75)", zIndex:200, display:"flex", alignItems:"flex-end", backdropFilter:"blur(4px)", WebkitBackdropFilter:"blur(4px)" }}>
          <div className="slide" onClick={e=>e.stopPropagation()} style={{ background:"#0D1220", borderRadius:"20px 20px 0 0", border:`1px solid rgba(255,211,0,.2)`, padding:"24px 20px calc(24px + env(safe-area-inset-bottom))", width:"100%" }}>
            <div style={{ width:36, height:4, background:"#2a3040", borderRadius:2, margin:"0 auto 20px" }}/>
            <div style={{ fontSize:17, fontWeight:700, marginBottom:18 }}>매매내역 추가</div>
            <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>날짜 *</div><input style={inp} type="date" value={tForm.date} onChange={e=>setTForm(f=>({...f,date:e.target.value}))}/></div>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>구분 *</div>
                <select style={sel} value={tForm.type} onChange={e=>setTForm(f=>({...f,type:e.target.value}))}>
                  <option value="buy">매수</option>
                  <option value="sell">매도</option>
                </select>
              </div>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>수량 *</div><input style={inp} type="number" inputMode="numeric" placeholder="주" value={tForm.qty} onChange={e=>setTForm(f=>({...f,qty:e.target.value}))}/></div>
              <div><div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>단가 (원) *</div><input style={inp} type="number" inputMode="numeric" placeholder="원" value={tForm.price} onChange={e=>setTForm(f=>({...f,price:e.target.value}))}/></div>
            </div>
            <div style={{ display:"flex", gap:10, marginTop:20 }}>
              <button style={{ ...btnG, flex:1, padding:"13px" }} onClick={()=>setTradeModal(null)}>취소</button>
              <button style={{ ...btnY, flex:2 }} onClick={saveTrade}>저장</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
