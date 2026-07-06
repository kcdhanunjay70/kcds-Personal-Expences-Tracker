const $ = (s) => document.querySelector(s);
const money = (v) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(v)||0);
const colors = window.CATEGORY_COLORS;
const today = new Date();
let expenses=[], settings={monthlyBudget:40000}, spendingChart, categoryChart;
const esc=(v)=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

$("#todayLabel").textContent=today.toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
$("#monthFilter").value=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}`;
$("#date").valueAsDate=today;

async function api(path,options={}){const r=await fetch(path,options);const d=r.status===204?{}:await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed");return d}
function filtered(){const q=$("#searchInput").value.toLowerCase(),c=$("#categoryFilter").value,m=$("#monthFilter").value;return expenses.filter(x=>(!q||`${x.title} ${x.notes}`.toLowerCase().includes(q))&&(!c||x.category===c)&&(!m||x.date.startsWith(m)))}
function monthItems(offset=0){const d=new Date(today.getFullYear(),today.getMonth()+offset,1),key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;return expenses.filter(x=>x.date.startsWith(key))}
function icon(category){return {"Food & Dining":"FD","Transport":"TR","Shopping":"SH","Bills & Utilities":"BU","Entertainment":"EN","Health":"HL","Education":"ED","Housing":"HO","Subscriptions":"SU","Travel":"TV","Insurance":"IN","Personal Care":"PC","Other":"OT"}[category]||"EX"}

function render(){
  const rows=filtered().sort((a,b)=>b.date.localeCompare(a.date));
  $("#expenseTable").innerHTML=rows.map(x=>`<tr><td><div class="expense"><i style="--cat:${colors[x.category]}">${icon(x.category)}</i><div><strong>${esc(x.title)}${x.recurring?'<b class="repeat">↻</b>':""}</strong><small>${esc(x.notes||"Expense")}</small></div></div></td><td><span class="category-pill">${esc(x.category)}</span></td><td><span class="payment">${esc(x.paymentMethod)}</span></td><td>${new Date(x.date+"T00:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}</td><td class="amount-cell">−${money(x.amount)}</td><td><div class="row-actions"><button data-edit="${x.id}">Edit</button><button data-delete="${x.id}">×</button></div></td></tr>`).join("");
  $("#emptyState").hidden=rows.length>0;$("#resultCount").textContent=`${rows.length} transaction${rows.length===1?"":"s"}`;
  summary();charts();
}
function summary(){
  const current=monthItems(),previous=monthItems(-1),total=current.reduce((s,x)=>s+x.amount,0),prior=previous.reduce((s,x)=>s+x.amount,0),days=new Set(current.map(x=>x.date)).size;
  const change=prior?((total-prior)/prior*100):0,budget=Number(settings.monthlyBudget)||40000,recurring=current.filter(x=>x.recurring);
  $("#monthlyTotal").textContent=$("#heroTotal").textContent=money(total);$("#dailyAverage").textContent=money(days?total/days:0);$("#activeDays").textContent=`${days} active day${days===1?"":"s"}`;
  $("#monthChange").textContent=`${change>0?"↑":change<0?"↓":"→"} ${Math.abs(change).toFixed(0)}%`;$("#monthChange").className=change>0?"bad":"good";
  $("#budgetLeft").textContent=money(Math.max(budget-total,0));$("#budgetSpent").textContent=money(total);$("#editBudget").textContent=money(budget);
  $("#budgetProgress").style.width=`${Math.min(total/budget*100,100)}%`;$("#budgetProgress").className=total>budget?"over":"";
  $("#recurringTotal").textContent=money(recurring.reduce((s,x)=>s+x.amount,0));$("#recurringCount").textContent=`${recurring.length} recurring payment${recurring.length===1?"":"s"}`;
  const totals={};current.forEach(x=>totals[x.category]=(totals[x.category]||0)+x.amount);const top=Object.entries(totals).sort((a,b)=>b[1]-a[1])[0];
  $("#heroCategory").textContent=top?.[0]||"No expenses yet";$("#heroInsight").textContent=top?`${money(top[1])} · ${Math.round(top[1]/total*100)}% of this month's spend`:"Add a transaction to unlock insights.";
}
function charts(){
  const source=$("#chartRange").value==="all"?expenses:monthItems(),days={},cats={};source.forEach(x=>{days[x.date]=(days[x.date]||0)+x.amount;cats[x.category]=(cats[x.category]||0)+x.amount});
  const dates=Object.keys(days).sort(),labels=dates.map(d=>new Date(d+"T00:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"short"}));
  spendingChart?.destroy();spendingChart=new Chart($("#spendingChart"),{type:"line",data:{labels,datasets:[{data:dates.map(d=>days[d]),borderColor:"#1768e8",backgroundColor:"rgba(23,104,232,.1)",fill:true,tension:.42,pointRadius:3,pointBackgroundColor:"#1768e8",borderWidth:2.5}]},options:{maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>money(c.raw)}}},scales:{x:{grid:{display:false}},y:{beginAtZero:true,grid:{color:"rgba(120,140,160,.12)"},ticks:{callback:v=>money(v)}}}}});
  const keys=Object.keys(cats),values=Object.values(cats);categoryChart?.destroy();categoryChart=new Chart($("#categoryChart"),{type:"doughnut",data:{labels:keys,datasets:[{data:values,backgroundColor:keys.map(k=>colors[k]),borderWidth:0,hoverOffset:6}]},options:{cutout:"74%",plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>`${c.label}: ${money(c.raw)}`}}}}});
  const total=values.reduce((a,b)=>a+b,0);$("#categoryTotal").textContent=money(total);$("#categoryLegend").innerHTML=keys.sort((a,b)=>cats[b]-cats[a]).slice(0,5).map(k=>`<div><i style="background:${colors[k]}"></i><span>${esc(k)}</span><strong>${total?Math.round(cats[k]/total*100):0}%</strong></div>`).join("");
}
function openModal(item=null){$("#expenseForm").reset();$("#expenseId").value=item?.id||"";$("#modalTitle").textContent=item?"Edit expense":"Add an expense";$("#saveButton").textContent=item?"Update expense":"Save expense";$("#title").value=item?.title||"";$("#amount").value=item?.amount||"";$("#date").value=item?.date||new Date().toISOString().slice(0,10);$("#category").value=item?.category||"Food & Dining";$("#paymentMethod").value=item?.paymentMethod||"UPI";$("#notes").value=item?.notes||"";$("#recurring").checked=!!item?.recurring;$("#formError").textContent="";$("#modal").hidden=false;setTimeout(()=>$("#title").focus(),50)}
function closeModal(){$("#modal").hidden=true}
function toast(msg){$("#toast").textContent=msg;$("#toast").classList.add("show");setTimeout(()=>$("#toast").classList.remove("show"),2200)}

$("#expenseForm").addEventListener("submit",async e=>{e.preventDefault();const id=$("#expenseId").value,payload={title:$("#title").value,amount:$("#amount").value,date:$("#date").value,category:$("#category").value,paymentMethod:$("#paymentMethod").value,notes:$("#notes").value,recurring:$("#recurring").checked};$("#saveButton").disabled=true;try{const result=await api(id?`/api/expenses/${id}`:"/api/expenses",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});if(id)expenses=expenses.map(x=>x.id===id?result:x);else expenses.push(result);closeModal();render();toast(id?"Expense updated":"Expense added")}catch(err){$("#formError").textContent=err.message}finally{$("#saveButton").disabled=false}});
$("#expenseTable").addEventListener("click",async e=>{const edit=e.target.dataset.edit,del=e.target.dataset.delete;if(edit)openModal(expenses.find(x=>x.id===edit));if(del&&confirm("Delete this expense?")){try{await api(`/api/expenses/${del}`,{method:"DELETE"});expenses=expenses.filter(x=>x.id!==del);render();toast("Expense deleted")}catch(err){toast(err.message)}}});
["openModal","quickExpense"].forEach(id=>$("#"+id).addEventListener("click",()=>openModal()));$("#closeModal").addEventListener("click",closeModal);$("#cancelModal").addEventListener("click",closeModal);$("#modal").addEventListener("click",e=>{if(e.target===$("#modal"))closeModal()});
["searchInput","categoryFilter","monthFilter","chartRange"].forEach(id=>$("#"+id).addEventListener(id==="searchInput"?"input":"change",render));
$("#clearFilters").addEventListener("click",()=>{$("#searchInput").value="";$("#categoryFilter").value="";$("#monthFilter").value="";render()});
$("#editBudget").addEventListener("click",()=>{$("#budgetInput").value=settings.monthlyBudget;$("#budgetPopover").hidden=false;$("#budgetInput").focus()});$("#cancelBudget").addEventListener("click",()=>$("#budgetPopover").hidden=true);
$("#saveBudget").addEventListener("click",async()=>{try{settings=await api("/api/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({monthlyBudget:$("#budgetInput").value})});$("#budgetPopover").hidden=true;summary();toast("Budget updated")}catch(err){toast(err.message)}});
$("#themeToggle").addEventListener("click",()=>{document.body.classList.toggle("dark");localStorage.setItem("finora-theme",document.body.classList.contains("dark")?"dark":"light")});$("#menuButton").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));if(localStorage.getItem("finora-theme")==="dark")document.body.classList.add("dark");
Promise.all([api("/api/expenses"),api("/api/settings")]).then(([items,prefs])=>{expenses=items;settings=prefs;render()}).catch(err=>toast(err.message));
