(() => {
  "use strict";

  const baseUrl = window.location.origin;
  document.getElementById("base-url-label").textContent = baseUrl;

  let authToken = "";
  let authUser = null;

  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabBtns.forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".tab-panel").forEach((panel) => {
        panel.classList.toggle("active", panel.id === `panel-${target}`);
      });
    });
  });

  async function checkHealth() {
    const dot = document.getElementById("health-dot");
    const text = document.getElementById("health-text");
    dot.className = "dot dot-loading";
    text.textContent = "Checking PostgreSQL connection...";

    const start = performance.now();
    try {
      const res = await fetch("/api/health");
      const ms = Math.round(performance.now() - start);
      const data = await res.json();
      if (res.ok && data.database === "connected") {
        dot.className = "dot dot-ok";
        text.textContent = `PostgreSQL Connected · ${ms}ms`;
      } else {
        dot.className = "dot dot-err";
        text.textContent = `Unhealthy (${res.status})`;
      }
    } catch (err) {
      dot.className = "dot dot-err";
      text.textContent = `Health check failed: ${err.message}`;
    }
  }
  document.getElementById("btn-recheck").addEventListener("click", checkHealth);
  checkHealth();

  const authStatusEl = document.getElementById("auth-status");
  const authFeedbackEl = document.getElementById("auth-feedback");

  function setAuthState(token, user, message = "", isErr = false) {
    authToken = token || "";
    authUser = user || null;
    if (authToken && authUser) {
      authStatusEl.textContent = `Signed in as ${authUser.name} (${authUser.email})`;
      authStatusEl.classList.add("authed");
    } else {
      authStatusEl.textContent = "Not authenticated";
      authStatusEl.classList.remove("authed");
    }
    authFeedbackEl.textContent = message;
    authFeedbackEl.className = `auth-feedback ${isErr ? "err" : "ok"}`;
  }

  async function doAuth(endpoint) {
    const name = document.getElementById("auth-name").value.trim();
    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;

    const payload = endpoint === "signup" ? { name, email, password } : { email, password };
    authFeedbackEl.textContent = "Sending request...";
    authFeedbackEl.className = "auth-feedback";

    try {
      const res = await fetch(`/api/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail = data.details?.[0]?.message;
        setAuthState("", null, `${res.status}: ${data.error}${detail ? ` — ${detail}` : ""}`, true);
        return;
      }
      setAuthState(data.token, data.user, `${res.status} OK — JWT saved in memory for endpoint testing below.`);
    } catch (err) {
      setAuthState("", null, `Request failed: ${err.message}`, true);
    }
  }

  document.getElementById("btn-login").addEventListener("click", () => doAuth("login"));
  document.getElementById("btn-signup").addEventListener("click", () => doAuth("signup"));
  document.getElementById("btn-clear-token").addEventListener("click", () => {
    setAuthState("", null, "Token cleared.");
  });

  const today = new Date().toISOString().slice(0, 10);
  const thisMonth = today.slice(0, 7);

  const GROUPS = [
    {
      name: "System & Authentication",
      items: [
        {
          method: "GET",
          path: "/api/health",
          auth: false,
          desc: "Live API & Neon PostgreSQL health check (SELECT 1)",
        },
        {
          method: "GET",
          path: "/api/auth/me",
          auth: true,
          desc: "Verify current Bearer JWT and return user profile",
        },
      ],
    },
    {
      name: "Transactions (Expenses & Income)",
      items: [
        {
          method: "GET",
          path: "/api/expenses",
          auth: true,
          desc: "List user's transactions filtered by month, type, category, or search",
          defaultQuery: `month=${thisMonth}`,
        },
        {
          method: "GET",
          path: "/api/expenses/summary",
          auth: true,
          desc: "Monthly total, income, cumulative balance & vs-last-month category deltas",
          defaultQuery: `month=${thisMonth}`,
        },
        {
          method: "GET",
          path: "/api/expenses/categories",
          auth: true,
          desc: "Return allowed expense & income categories",
        },
        {
          method: "POST",
          path: "/api/expenses",
          auth: true,
          desc: "Create a new expense or income row in PostgreSQL",
          defaultBody: {
            title: "Coffee & Sandwich",
            amount: 185.5,
            category: "Food",
            type: "expense",
            expense_date: today,
            notes: "Tested from Backend API Explorer",
          },
        },
        {
          method: "PUT",
          path: "/api/expenses/:id",
          auth: true,
          desc: "Update an existing transaction owned by the authenticated user (IDOR-safe)",
          hasId: true,
          defaultBody: {
            title: "Updated Lunch",
            amount: 240,
            category: "Food",
            type: "expense",
            expense_date: today,
            notes: "Edited live",
          },
        },
        {
          method: "DELETE",
          path: "/api/expenses/:id",
          auth: true,
          desc: "Delete a transaction owned by the authenticated user",
          hasId: true,
        },
      ],
    },
    {
      name: "Savings Goals",
      items: [
        {
          method: "GET",
          path: "/api/goals",
          auth: true,
          desc: "List all savings goals for the authenticated user",
        },
        {
          method: "POST",
          path: "/api/goals",
          auth: true,
          desc: "Create a new savings goal",
          defaultBody: {
            title: "Emergency Fund",
            target_amount: 50000,
            current_amount: 12000,
            target_date: "2027-06-30",
            icon: "health",
          },
        },
        {
          method: "PUT",
          path: "/api/goals/:id",
          auth: true,
          desc: "Update goal details or add saved funds",
          hasId: true,
          defaultBody: {
            title: "Emergency Fund",
            target_amount: 50000,
            current_amount: 18000,
            target_date: "2027-06-30",
            icon: "health",
          },
        },
        {
          method: "DELETE",
          path: "/api/goals/:id",
          auth: true,
          desc: "Delete a savings goal",
          hasId: true,
        },
      ],
    },
    {
      name: "Monthly Budgets",
      items: [
        {
          method: "GET",
          path: "/api/budgets",
          auth: true,
          desc: "List category budgets joined with real monthly spend from PostgreSQL",
          defaultQuery: `month=${thisMonth}`,
        },
        {
          method: "POST",
          path: "/api/budgets",
          auth: true,
          desc: "Create or upsert a monthly category budget (UNIQUE user_id, category)",
          defaultBody: {
            category: "Food",
            limit_amount: 6000,
          },
        },
        {
          method: "DELETE",
          path: "/api/budgets/:id",
          auth: true,
          desc: "Delete a category budget",
          hasId: true,
        },
      ],
    },
  ];

  const root = document.getElementById("endpoints-root");

  GROUPS.forEach((group) => {
    const h = document.createElement("h3");
    h.className = "group-title";
    h.textContent = group.name;
    root.appendChild(h);

    group.items.forEach((ep) => {
      const card = document.createElement("div");
      card.className = "endpoint-card";

      const summaryBtn = document.createElement("button");
      summaryBtn.type = "button";
      summaryBtn.className = "endpoint-summary";
      summaryBtn.innerHTML = `
        <div class="endpoint-left">
          <span class="method m-${ep.method}">${ep.method}</span>
          <span class="ep-path">${ep.path}</span>
          <span class="ep-desc">${ep.desc}</span>
        </div>
        <div class="ep-right">
          <span class="lock-pill ${ep.auth ? "lock-auth" : "lock-pub"}">${ep.auth ? "JWT Required" : "Public"}</span>
        </div>
      `;

      const body = document.createElement("div");
      body.className = "endpoint-body";

      let idInput = null;
      let queryInput = null;
      let bodyInput = null;

      if (ep.hasId || ep.defaultQuery !== undefined) {
        const grid = document.createElement("div");
        grid.className = "ep-form-grid";

        if (ep.hasId) {
          const wrap = document.createElement("div");
          wrap.innerHTML = `<label class="field-label">Path Parameter (:id)</label>`;
          idInput = document.createElement("input");
          idInput.type = "number";
          idInput.min = "1";
          idInput.placeholder = "e.g. 1";
          wrap.appendChild(idInput);
          grid.appendChild(wrap);
        }

        if (ep.defaultQuery !== undefined) {
          const wrap = document.createElement("div");
          wrap.innerHTML = `<label class="field-label">Query String (optional)</label>`;
          queryInput = document.createElement("input");
          queryInput.type = "text";
          queryInput.value = ep.defaultQuery;
          queryInput.placeholder = "category=Food&month=2026-12";
          wrap.appendChild(queryInput);
          grid.appendChild(wrap);
        }

        body.appendChild(grid);
      }

      if (ep.defaultBody) {
        const wrap = document.createElement("div");
        wrap.style.marginBottom = "12px";
        wrap.innerHTML = `<label class="field-label">JSON Request Body</label>`;
        bodyInput = document.createElement("textarea");
        bodyInput.className = "json-editor";
        bodyInput.value = JSON.stringify(ep.defaultBody, null, 2);
        wrap.appendChild(bodyInput);
        body.appendChild(wrap);
      }

      const runBar = document.createElement("div");
      runBar.className = "run-bar";
      const sendBtn = document.createElement("button");
      sendBtn.type = "button";
      sendBtn.className = "btn btn-primary";
      sendBtn.textContent = `Send ${ep.method} Request`;
      const metaSpan = document.createElement("span");
      metaSpan.className = "resp-meta";
      runBar.appendChild(sendBtn);
      runBar.appendChild(metaSpan);
      body.appendChild(runBar);

      const pre = document.createElement("pre");
      pre.className = "resp-box";
      pre.textContent = "// Click 'Send Request' to inspect the live response from Render + Neon PostgreSQL";
      body.appendChild(pre);

      summaryBtn.addEventListener("click", () => {
        card.classList.toggle("open");
      });

      sendBtn.addEventListener("click", async () => {
        let url = ep.path;
        if (ep.hasId) {
          const idVal = idInput.value.trim();
          if (!idVal) {
            metaSpan.className = "resp-meta resp-4xx";
            metaSpan.textContent = "Enter an :id first";
            return;
          }
          url = url.replace(":id", encodeURIComponent(idVal));
        }
        if (queryInput && queryInput.value.trim()) {
          url += `?${queryInput.value.trim().replace(/^\?/, "")}`;
        }

        const headers = {};
        if (ep.auth && authToken) {
          headers.Authorization = `Bearer ${authToken}`;
        }

        let reqBody;
        if (bodyInput) {
          headers["Content-Type"] = "application/json";
          try {
            JSON.parse(bodyInput.value);
            reqBody = bodyInput.value;
          } catch (e) {
            metaSpan.className = "resp-meta resp-4xx";
            metaSpan.textContent = `Invalid JSON: ${e.message}`;
            return;
          }
        }

        sendBtn.disabled = true;
        metaSpan.className = "resp-meta";
        metaSpan.textContent = "Sending...";
        const t0 = performance.now();

        try {
          const res = await fetch(url, { method: ep.method, headers, body: reqBody });
          const ms = Math.round(performance.now() - t0);
          const raw = await res.text();
          let formatted = raw;
          try {
            formatted = JSON.stringify(JSON.parse(raw), null, 2);
          } catch {
            // keep plain text
          }
          const cls = res.status >= 500 ? "resp-5xx" : res.status >= 400 ? "resp-4xx" : "resp-2xx";
          metaSpan.className = `resp-meta ${cls}`;
          metaSpan.textContent = `HTTP ${res.status} · ${ms}ms`;
          pre.textContent = formatted;
        } catch (err) {
          metaSpan.className = "resp-meta resp-5xx";
          metaSpan.textContent = `Network Error`;
          pre.textContent = err.message;
        } finally {
          sendBtn.disabled = false;
        }
      });

      card.appendChild(summaryBtn);
      card.appendChild(body);
      root.appendChild(card);
    });
  });
})();
