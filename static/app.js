const $ = (selector) => document.querySelector(selector);
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const categories = window.CATEGORY_COLORS;
let expenses = [], spendingChart, categoryChart;
let budget = Number(localStorage.getItem("spendly-budget")) || 30000;

const today = new Date();
$("#todayLabel").textContent = today.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
$("#monthFilter").value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
$("#date").valueAsDate = today;

async function loadExpenses() {
  const response = await fetch("/api/expenses");
  expenses = await response.json();
  render();
}

function filteredExpenses() {
  const search = $("#searchInput").value.toLowerCase();
  const category = $("#categoryFilter").value;
  const month = $("#monthFilter").value;
  return expenses.filter((item) =>
    (!search || item.title.toLowerCase().includes(search)) &&
    (!category || item.category === category) &&
    (!month || item.date.startsWith(month))
  );
}

function render() {
  const visible = filteredExpenses().sort((a, b) => b.date.localeCompare(a.date));
  $("#expenseTable").innerHTML = visible.map((item) => {
    const color = categories[item.category] || "#93a0b4";
    return `<tr>
      <td><div class="expense-name"><span class="category-icon" style="background:${color}18;color:${color}">${item.category[0]}</span><div><strong>${escapeHtml(item.title)}</strong><small>Expense</small></div></div></td>
      <td><span class="pill">${item.category}</span></td>
      <td>${new Date(item.date + "T00:00:00").toLocaleDateString("en-IN", { day:"numeric", month:"short", year:"numeric" })}</td>
      <td class="amount-cell">−${money(item.amount)}</td>
      <td><div class="row-actions"><button onclick="editExpense('${item.id}')" title="Edit">✎</button><button onclick="deleteExpense('${item.id}')" title="Delete">×</button></div></td>
    </tr>`;
  }).join("");
  $("#emptyState").style.display = visible.length ? "none" : "block";
  $("#resultCount").textContent = `${visible.length} transaction${visible.length === 1 ? "" : "s"}`;
  updateSummary();
  updateCharts();
}

function monthItems(offset = 0) {
  const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return expenses.filter((item) => item.date.startsWith(key));
}

function updateSummary() {
  const current = monthItems(), previous = monthItems(-1);
  const total = current.reduce((sum, item) => sum + item.amount, 0);
  const previousTotal = previous.reduce((sum, item) => sum + item.amount, 0);
  const days = new Set(current.map((item) => item.date)).size;
  const change = previousTotal ? ((total - previousTotal) / previousTotal) * 100 : 0;
  $("#monthlyTotal").textContent = money(total);
  $("#dailyAverage").textContent = money(days ? total / days : 0);
  $("#activeDays").textContent = `${days} active day${days === 1 ? "" : "s"}`;
  $("#monthChange").textContent = `${change >= 0 ? "↑" : "↓"} ${Math.abs(change).toFixed(0)}%`;
  $("#monthChange").className = `trend ${change >= 0 ? "up" : "down"}`;
  $("#budgetLeft").textContent = `${money(Math.max(budget - total, 0))} left`;
  $("#budgetSpent").textContent = money(total);
  $("#budgetTotal").textContent = money(budget);
  $("#budgetProgress").style.width = `${Math.min((total / budget) * 100, 100)}%`;
  $("#budgetProgress").style.background = total > budget ? "#e45858" : "";
}

function updateCharts() {
  const source = $("#chartRange").value === "all" ? expenses : monthItems();
  const perDay = {};
  source.forEach((item) => perDay[item.date] = (perDay[item.date] || 0) + item.amount);
  const labels = Object.keys(perDay).sort();
  const chartLabels = labels.map((d) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day:"numeric", month:"short" }));
  if (spendingChart) spendingChart.destroy();
  spendingChart = new Chart($("#spendingChart"), { type:"line", data:{ labels:chartLabels, datasets:[{ data:labels.map((d) => perDay[d]), borderColor:"#7465e8", backgroundColor:"rgba(116,101,232,.12)", fill:true, tension:.42, pointRadius:3, pointBackgroundColor:"#7465e8", borderWidth:2.5 }] }, options:{ maintainAspectRatio:false, plugins:{ legend:{display:false}, tooltip:{ callbacks:{label:(c)=>money(c.raw)} } }, scales:{ x:{grid:{display:false},ticks:{color:"#8b8e9d"}}, y:{beginAtZero:true,grid:{color:"rgba(140,140,160,.12)"},ticks:{color:"#8b8e9d",callback:(v)=>`₹${v/1000}k`}} } } });
  const totals = {};
  source.forEach((item) => totals[item.category] = (totals[item.category] || 0) + item.amount);
  const categoryLabels = Object.keys(totals), categoryValues = Object.values(totals);
  if (categoryChart) categoryChart.destroy();
  categoryChart = new Chart($("#categoryChart"), { type:"doughnut", data:{ labels:categoryLabels, datasets:[{ data:categoryValues, backgroundColor:categoryLabels.map((c)=>categories[c]), borderWidth:0, hoverOffset:5 }] }, options:{ cutout:"72%", plugins:{legend:{display:false},tooltip:{callbacks:{label:(c)=>`${c.label}: ${money(c.raw)}`}}} } });
  const total = categoryValues.reduce((a,b)=>a+b,0);
  $("#categoryTotal").textContent = money(total);
  $("#categoryLegend").innerHTML = categoryLabels.slice(0, 6).map((label) => `<div class="legend-item"><i style="background:${categories[label]}"></i><span>${label}</span><strong>${total ? Math.round(totals[label]/total*100) : 0}%</strong></div>`).join("");
}

function openModal(item = null) {
  $("#expenseForm").reset();
  $("#expenseId").value = item?.id || "";
  $("#modalTitle").textContent = item ? "Edit expense" : "Add an expense";
  $("#saveButton").textContent = item ? "Update expense" : "Save expense";
  $("#title").value = item?.title || "";
  $("#amount").value = item?.amount || "";
  $("#date").value = item?.date || new Date().toISOString().slice(0,10);
  $("#category").value = item?.category || "Food & Dining";
  $("#formError").textContent = "";
  $("#modal").hidden = false;
  setTimeout(() => $("#title").focus(), 50);
}
function closeModal() { $("#modal").hidden = true; }
window.editExpense = (id) => openModal(expenses.find((item) => item.id === id));
window.deleteExpense = async (id) => {
  if (!confirm("Delete this expense?")) return;
  const response = await fetch(`/api/expenses/${id}`, { method:"DELETE" });
  if (response.ok) { expenses = expenses.filter((item) => item.id !== id); render(); showToast("Expense deleted"); }
};
function escapeHtml(value) { const div = document.createElement("div"); div.textContent = value; return div.innerHTML; }
function showToast(message) { $("#toast").textContent = message; $("#toast").classList.add("show"); setTimeout(() => $("#toast").classList.remove("show"), 2200); }

$("#expenseForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = $("#expenseId").value;
  const payload = { title:$("#title").value, amount:$("#amount").value, date:$("#date").value, category:$("#category").value };
  $("#saveButton").disabled = true;
  const response = await fetch(id ? `/api/expenses/${id}` : "/api/expenses", { method:id ? "PUT" : "POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload) });
  const result = response.status === 204 ? {} : await response.json();
  $("#saveButton").disabled = false;
  if (!response.ok) return $("#formError").textContent = result.error || "Something went wrong.";
  if (id) expenses = expenses.map((item) => item.id === id ? result : item); else expenses.push(result);
  closeModal(); render(); showToast(id ? "Expense updated" : "Expense added");
});
$("#openModal").addEventListener("click", () => openModal());
$("#closeModal").addEventListener("click", closeModal);
$("#cancelModal").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (e) => { if (e.target === $("#modal")) closeModal(); });
["searchInput","categoryFilter","monthFilter","chartRange"].forEach((id) => $(`#${id}`).addEventListener(id === "searchInput" ? "input" : "change", render));
$("#clearFilters").addEventListener("click", () => { $("#searchInput").value=""; $("#categoryFilter").value=""; $("#monthFilter").value=""; render(); });
$("#editBudget").addEventListener("click", () => { const value = Number(prompt("Set your monthly budget (₹)", budget)); if (value > 0) { budget=value; localStorage.setItem("spendly-budget", budget); updateSummary(); } });
$("#themeToggle").addEventListener("click", () => { document.body.classList.toggle("dark"); localStorage.setItem("spendly-theme", document.body.classList.contains("dark") ? "dark" : "light"); });
$("#menuButton").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
if (localStorage.getItem("spendly-theme") === "dark") document.body.classList.add("dark");
loadExpenses().catch(() => showToast("Could not load expenses"));
