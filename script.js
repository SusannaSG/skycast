"use strict";

/* ---------- Config ---------- */
const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";
const RECENT_KEY = "skycast-recent";
const UNIT_KEY = "skycast-unit";
const MAX_RECENT = 5;

/* ---------- Elements ---------- */
const $ = (id) => document.getElementById(id);
const els = {
  form: $("search-form"),
  input: $("city-input"),
  locate: $("locate-btn"),
  unit: $("unit-btn"),
  recent: $("recent"),
  status: $("status"),
  weather: $("weather"),
  place: $("place"),
  updated: $("updated"),
  icon: $("icon"),
  temp: $("temp"),
  desc: $("desc"),
  feels: $("feels"),
  humidity: $("humidity"),
  wind: $("wind"),
  forecast: $("forecast")
};

/* ---------- State ---------- */
let unit = "C";
let data = null; // { label, current, daily }

/* ---------- Helpers ---------- */
function describe(code) {
  if (code === 0) return ["☀️", "Clear sky"];
  if (code === 1) return ["🌤️", "Mainly clear"];
  if (code === 2) return ["⛅", "Partly cloudy"];
  if (code === 3) return ["☁️", "Overcast"];
  if (code === 45 || code === 48) return ["🌫️", "Fog"];
  if (code >= 51 && code <= 57) return ["🌦️", "Drizzle"];
  if (code >= 61 && code <= 67) return ["🌧️", "Rain"];
  if (code >= 71 && code <= 77) return ["❄️", "Snow"];
  if (code >= 80 && code <= 82) return ["🌧️", "Rain showers"];
  if (code === 85 || code === 86) return ["🌨️", "Snow showers"];
  if (code >= 95) return ["⛈️", "Thunderstorm"];
  return ["🌡️", "Unknown"];
}

function convert(celsius) {
  const value = unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  return Math.round(value) + "°";
}

function setStatus(message, isError) {
  els.status.textContent = message;
  els.status.classList.toggle("error", Boolean(isError));
}

function friendlyError(err) {
  if (err instanceof TypeError) {
    return "Network error. Check your internet connection and try again.";
  }
  return err.message || "Something went wrong. Please try again.";
}

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Request failed (" + res.status + ").");
  return res.json();
}

/* ---------- Storage ---------- */
function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    /* storage unavailable, ignore */
  }
}

function getRecent() {
  try {
    const list = JSON.parse(readStorage(RECENT_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveRecent(city) {
  const list = getRecent().filter(
    (c) => c.toLowerCase() !== city.toLowerCase()
  );
  list.unshift(city);
  writeStorage(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  renderRecent();
}

function renderRecent() {
  els.recent.innerHTML = "";
  getRecent().forEach((city) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = city;
    chip.addEventListener("click", () => {
      els.input.value = city;
      searchCity(city);
    });
    els.recent.appendChild(chip);
  });
}

/* ---------- Data loading ---------- */
async function searchCity(name) {
  const query = name.trim();
  if (!query) return;

  setStatus("Searching...");
  try {
    const geo = await fetchJSON(
      GEO_URL +
        "?name=" + encodeURIComponent(query) +
        "&count=1&language=en&format=json"
    );

    if (!geo.results || geo.results.length === 0) {
      throw new Error('No city found for "' + query + '". Check the spelling.');
    }

    const place = geo.results[0];
    const label = [place.name, place.admin1, place.country]
      .filter(Boolean)
      .join(", ");

    await loadWeather(place.latitude, place.longitude, label);
    saveRecent(place.name);
  } catch (err) {
    setStatus(friendlyError(err), true);
  }
}

async function loadWeather(lat, lon, label) {
  setStatus("Loading weather...");
  const url =
    WEATHER_URL +
    "?latitude=" + lat +
    "&longitude=" + lon +
    "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min" +
    "&timezone=auto&forecast_days=5";

  const result = await fetchJSON(url);
  data = { label, current: result.current, daily: result.daily };
  render();
  setStatus("");
}

function useMyLocation() {
  if (!navigator.geolocation) {
    setStatus("Your browser does not support location.", true);
    return;
  }
  setStatus("Getting your location...");
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        await loadWeather(pos.coords.latitude, pos.coords.longitude, "Your location");
      } catch (err) {
        setStatus(friendlyError(err), true);
      }
    },
    () => setStatus("Could not get your location. Allow location access or search a city.", true)
  );
}

/* ---------- Rendering ---------- */
function render() {
  if (!data) return;
  const { label, current, daily } = data;
  const [icon, text] = describe(current.weather_code);

  els.weather.hidden = false;
  els.place.textContent = label;

  const when = new Date(current.time);
  els.updated.textContent =
    "Local time there: " +
    when.toLocaleString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });

  els.icon.textContent = icon;
  els.temp.textContent = convert(current.temperature_2m) + unit;
  els.desc.textContent = text;
  els.feels.textContent = convert(current.apparent_temperature) + unit;
  els.humidity.textContent = current.relative_humidity_2m + "%";
  els.wind.textContent = Math.round(current.wind_speed_10m) + " km/h";

  els.forecast.innerHTML = "";
  daily.time.forEach((date, i) => {
    const [emoji, label2] = describe(daily.weather_code[i]);
    const name =
      i === 0
        ? "Today"
        : new Date(date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" });

    const li = document.createElement("li");
    li.className = "day";
    li.title = label2;

    const nameEl = document.createElement("span");
    nameEl.className = "name";
    nameEl.textContent = name;

    const emojiEl = document.createElement("span");
    emojiEl.className = "emoji";
    emojiEl.textContent = emoji;
    emojiEl.setAttribute("aria-label", label2);

    const hi = document.createElement("span");
    hi.className = "hi";
    hi.textContent = convert(daily.temperature_2m_max[i]);

    const lo = document.createElement("span");
    lo.className = "lo";
    lo.textContent = " " + convert(daily.temperature_2m_min[i]);

    li.append(nameEl, emojiEl, hi, lo);
    els.forecast.appendChild(li);
  });
}

function toggleUnit() {
  unit = unit === "C" ? "F" : "C";
  writeStorage(UNIT_KEY, unit);
  els.unit.textContent = "°" + unit;
  render();
}

/* ---------- Events ---------- */
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  searchCity(els.input.value);
});
els.locate.addEventListener("click", useMyLocation);
els.unit.addEventListener("click", toggleUnit);

/* ---------- Init ---------- */
unit = readStorage(UNIT_KEY) === "F" ? "F" : "C";
els.unit.textContent = "°" + unit;
renderRecent();

const recent = getRecent();
if (recent.length > 0) {
  els.input.value = recent[0];
  searchCity(recent[0]);
}