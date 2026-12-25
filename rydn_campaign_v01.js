(function(root, factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else root.RydnCampaign = api;
})(typeof self !== "undefined" ? self : this, function() {
  "use strict";
  var KEY = "rydn_campaign_v1", ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  var AD_RE = /^[1-9][0-9]{0,3}$/, FB_RE = /^[0-9]{1,20}$/, DEV_RE = /^[A-Za-z0-9]{16}$/, DAY_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
  var HANDOFF_AD_RE = /^(?:[1-9][0-9]{0,3}|none|existing|test)$/;
  var SEE_MS = 2e3, SEND_MS = 3e3;
  function param(search, name) {
    var s = String(search || "").replace(/^\?/, "");
    if (!s) return null;
    var parts = s.split("&");
    for (var i = 0; i < parts.length; i++) {
      var eq = parts[i].indexOf("="), k = eq < 0 ? parts[i] : parts[i].slice(0, eq);
      if (k === name) return eq < 0 ? "" : parts[i].slice(eq + 1);
    }
    return null;
  }
  function parseAd(search) {
    var ad = param(search, "ad"), fb = param(search, "fb");
    return { ad: ad !== null && AD_RE.test(ad) ? ad : null, fb: fb !== null && FB_RE.test(fb) ? fb : null };
  }
  function kindOf(ua, standalone) {
    ua = String(ua || "");
    if (/FBAN|FBAV|FB_IAB|Instagram/.test(ua)) return "inapp";
    if (/iPhone|iPad|iPod/.test(ua)) return standalone ? "iphone-icon" : "iphone-safari";
    if (/Android/.test(ua)) return "android";
    if (/Windows|Macintosh|X11|CrOS|Linux/.test(ua)) return "computer";
    return "other";
  }
  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }
  function localDay(ms) {
    var d = new Date(ms);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function defaultEnv() {
    var g = typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : {};
    function get(n) {
      try {
        return g[n];
      } catch (e) {
        return void 0;
      }
    }
    var f = get("fetch"), mm = get("matchMedia"), st = get("setTimeout"), ct = get("clearTimeout");
    return {
      localStorage: get("localStorage"),
      location: get("location"),
      history: get("history"),
      document: get("document"),
      navigator: get("navigator"),
      fetch: f ? function(u, i) {
        return f.call(g, u, i);
      } : void 0,
      matchMedia: mm ? function(q) {
        return mm.call(g, q);
      } : void 0,
      now: function() {
        return Date.now();
      },
      setTimeout: st ? function(fn, ms) {
        return st.call(g, fn, ms);
      } : void 0,
      clearTimeout: ct ? function(x) {
        return ct.call(g, x);
      } : void 0,
      AbortController: get("AbortController"),
      crypto: get("crypto")
    };
  }
  function makeDevice(env) {
    var out = "", c = env.crypto;
    for (var guard = 0; out.length < 16 && guard < 100; guard++) {
      var b = new Uint8Array(32);
      if (c && c.getRandomValues) c.getRandomValues(b);
      else for (var j = 0; j < b.length; j++) b[j] = Math.floor(Math.random() * 256);
      for (var i = 0; i < b.length && out.length < 16; i++) if (b[i] < 248) out += ABC.charAt(b[i] % 62);
    }
    while (out.length < 16) out += ABC.charAt(Math.floor(Math.random() * 62));
    return out;
  }
  function create(envOrGetter) {
    var lastCfg = null;
    var waiting = false;
    var mem = null;
    function getEnv() {
      return typeof envOrGetter === "function" ? envOrGetter() : envOrGetter || defaultEnv();
    }
    function load(env) {
      try {
        var raw = env.localStorage.getItem(KEY);
        if (typeof raw === "string") {
          var r = JSON.parse(raw);
          if (r && DEV_RE.test(r.device) && HANDOFF_AD_RE.test(String(r.ad))) {
            mem = r;
            return r;
          }
        }
      } catch (e) {
      }
      return mem;
    }
    function save(env, rec) {
      mem = rec;
      try {
        env.localStorage.setItem(KEY, JSON.stringify(rec));
      } catch (e) {
      }
    }
    function standalone(env) {
      try {
        if (env.navigator && env.navigator.standalone === true) return true;
        if (env.matchMedia) return !!(env.matchMedia("(display-mode: standalone)").matches || env.matchMedia("(display-mode: fullscreen)").matches);
      } catch (e) {
      }
      return false;
    }
    function ua(env) {
      try {
        return env.navigator.userAgent || "";
      } catch (e) {
        return "";
      }
    }
    function readAddress(env) {
      var none = { ad: null, fb: null, d: null, clean: null }, u;
      try {
        u = new URL(String(env.location.href));
      } catch (e) {
        return none;
      }
      var q = parseAd(u.search), d = null, removed = false;
      var hp = u.hash.replace(/^#/, ""), hashParts = hp ? hp.split("&") : [], keepHash = [];
      for (var i = 0; i < hashParts.length; i++) {
        if (hashParts[i].indexOf("d=") === 0) {
          removed = true;
          var m = /^d=([A-Za-z0-9]{16})\.([A-Za-z0-9]{1,8})$/.exec(hashParts[i]);
          if (m && HANDOFF_AD_RE.test(m[2]) && d === null) d = { device: m[1], ad: m[2] };
        } else keepHash.push(hashParts[i]);
      }
      var sp = u.search.replace(/^\?/, ""), qs = sp ? sp.split("&") : [], keepQs = [];
      for (var k = 0; k < qs.length; k++) {
        var name = qs[k].split("=")[0];
        if (name === "ad" || name === "fb") removed = true;
        else keepQs.push(qs[k]);
      }
      var clean = null;
      if (removed) {
        u.search = keepQs.length ? "?" + keepQs.join("&") : "";
        u.hash = keepHash.length ? "#" + keepHash.join("&") : "";
        clean = u.href;
      }
      return { ad: q.ad, fb: q.fb, d, clean };
    }
    function post(env, cfg, row) {
      return new Promise(function(resolve) {
        var done = false, timer = null, ctl = null;
        function end(n) {
          if (done) return;
          done = true;
          try {
            if (timer !== null && env.clearTimeout) env.clearTimeout(timer);
          } catch (e) {
          }
          resolve(n);
        }
        try {
          if (!env.fetch) return end(0);
          var url = String(cfg.endpoint || "").replace(/\/+$/, "");
          if (!/\/v1\/hit$/.test(url)) url += "/v1/hit";
          var init = { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(row), credentials: "omit" };
          if (env.AbortController) {
            ctl = new env.AbortController();
            init.signal = ctl.signal;
          }
          if (env.setTimeout) timer = env.setTimeout(function() {
            try {
              if (ctl) ctl.abort();
            } catch (e) {
            }
            end(0);
          }, SEND_MS);
          env.fetch(url, init).then(function(r) {
            end(r && typeof r.status === "number" ? r.status : 0);
          }, function() {
            end(0);
          });
        } catch (e) {
          end(0);
        }
      });
    }
    function rowFor(rec, cfg, step, day, withFb) {
      var r = { v: 1, app: cfg.app, device: rec.device, ad: rec.ad, kind: rec.kind, step, day };
      if (withFb && rec.fb) r.fb = rec.fb;
      return r;
    }
    function permanent(status) {
      return status >= 400 && status < 500 && status !== 429;
    }
    function sendQueue(env, cfg) {
      var rec = load(env);
      if (!rec) return Promise.resolve();
      var today = localDay(env.now()), queue = [];
      if (rec.pending && DAY_RE.test(rec.pending) && rec.pending !== today && rec.pending !== rec.sentDay) queue.push({ step: "open", day: rec.pending });
      if (rec.sentDay !== today) queue.push({ step: "open", day: today });
      if (standalone(env) && !rec.home) queue.push({ step: "home-screen", day: today });
      var chain = Promise.resolve();
      queue.forEach(function(item) {
        chain = chain.then(function() {
          var cur = load(env) || rec;
          return post(env, cfg, rowFor(cur, cfg, item.step, item.day, item.step === "open")).then(function(status) {
            var r = load(env) || cur, ok = status === 204 || permanent(status);
            if (item.step === "home-screen") {
              if (ok) r.home = true;
            } else if (ok) {
              if (!r.sentDay || item.day > r.sentDay) r.sentDay = item.day;
              if (r.pending === item.day) r.pending = null;
              if (status === 204) delete r.fb;
            } else if (!r.pending) r.pending = item.day;
            save(env, r);
          });
        });
      });
      return chain.then(function() {
      }, function() {
      });
    }
    function whenSeen(env, fn) {
      var doc = env.document, done = false, timer = null;
      function visible() {
        try {
          return !doc || doc.visibilityState !== "hidden";
        } catch (e) {
          return true;
        }
      }
      function stop() {
        done = true;
        if (timer !== null) {
          try {
            env.clearTimeout(timer);
          } catch (e) {
          }
          timer = null;
        }
        try {
          if (doc && doc.removeEventListener) doc.removeEventListener("visibilitychange", onChange);
        } catch (e) {
        }
      }
      function arm() {
        if (done || timer !== null || !env.setTimeout) return;
        timer = env.setTimeout(function() {
          timer = null;
          if (done) return;
          if (visible()) {
            stop();
            fn();
          }
        }, SEE_MS);
      }
      function onChange() {
        if (done) return;
        if (visible()) arm();
        else if (timer !== null) {
          try {
            env.clearTimeout(timer);
          } catch (e) {
          }
          timer = null;
        }
      }
      try {
        if (doc && doc.addEventListener) doc.addEventListener("visibilitychange", onChange);
      } catch (e) {
      }
      if (visible()) arm();
    }
    function ensureRecord(env, o, addr) {
      var rec = load(env);
      if (rec) return rec;
      var kind = kindOf(ua(env), standalone(env)), device, ad;
      if (addr && addr.d) {
        device = addr.d.device;
        ad = addr.d.ad;
      } else {
        device = makeDevice(env);
        ad = o && o.existingUser ? "existing" : addr && addr.ad || "none";
      }
      rec = { device, ad, kind, sentDay: null, pending: null };
      if (addr && addr.fb && /^[0-9]+$/.test(ad)) rec.fb = addr.fb;
      save(env, rec);
      return rec;
    }
    return {
      create,
      parseAd,
      kindOf,
      start: function(o) {
        try {
          if (o) lastCfg = o;
          var env = getEnv(), addr = readAddress(env);
          if (addr.clean) {
            try {
              env.history.replaceState(env.history.state === void 0 ? null : env.history.state, "", addr.clean);
            } catch (e) {
            }
          }
          if (!o || o.personOpen === false) return;
          ensureRecord(env, o, addr);
          if (waiting) return;
          waiting = true;
          whenSeen(env, function() {
            sendQueue(env, o).then(null, function() {
            }).then(function() {
              waiting = false;
            });
          });
        } catch (e) {
        }
      },
      step: function(name) {
        try {
          if (name !== "home-screen" || !lastCfg) return;
          var env = getEnv(), rec = ensureRecord(env, lastCfg, null);
          if (rec.home) return;
          post(env, lastCfg, rowFor(rec, lastCfg, "home-screen", localDay(env.now()), false)).then(function(status) {
            if (status === 204 || permanent(status)) {
              var r = load(env) || rec;
              r.home = true;
              save(env, r);
            }
          });
        } catch (e) {
        }
      },
      handoff: function() {
        try {
          var env = getEnv(), rec = lastCfg || load(getEnv()) ? ensureRecord(env, lastCfg, null) : null;
          return rec ? "d=" + rec.device + "." + rec.ad : "";
        } catch (e) {
          return "";
        }
      },
      adopt: function(text) {
        try {
          var m = /(?:^|[#&\s])d=([A-Za-z0-9]{16})\.([1-9][0-9]{0,3})(?![A-Za-z0-9])/.exec(String(text));
          var env = getEnv(), rec = load(env);
          if (!m || !rec || rec.adopted || rec.ad !== "none" || rec.device === m[1]) return false;
          rec.device = m[1];
          rec.ad = m[2];
          rec.adopted = true;
          rec.sentDay = null;
          rec.pending = null;
          rec.home = false;
          delete rec.fb;
          save(env, rec);
          if (lastCfg && lastCfg.personOpen !== false && !waiting) {
            waiting = true;
            sendQueue(env, lastCfg).then(null, function() {
            }).then(function() {
              waiting = false;
            });
          }
          return true;
        } catch (e) {
          return false;
        }
      },
      markTest: function() {
        try {
          var env = getEnv(), rec = ensureRecord(env, lastCfg, null);
          rec.ad = "test";
          delete rec.fb;
          save(env, rec);
        } catch (e) {
        }
      }
    };
  }
  return create(defaultEnv);
});
