import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Cloud,
  CloudRain,
  CloudSun,
  Droplets,
  Sun,
  Wind,
} from 'lucide-react';
import { PLANNER_WEATHER_REGIONS } from '../../data/seedData';
import {
  InventoryBatch,
  WeatherForecastDay,
} from '../../types/zergro';

interface PlannerMapWeatherViewProps {
  inventory: InventoryBatch[];
}

function decodeWmoCode(code: number, tempHigh: number, humidity: number): { condition: string; impact: string } {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      condition: 'Rain Showers',
      impact: `High humidity (${humidity}%) shortens bakery & leafy greens shelf life by 1–1.5 days.`,
    };
  }
  if (tempHigh >= 32) {
    return {
      condition: code <= 1 ? 'Hot & Sunny' : 'Warm & Humid',
      impact: `Peak ${tempHigh}°C heat accelerates produce ripening; move expiry forward by 1–2 days.`,
    };
  }
  if (code === 0 || code === 1) {
    return {
      condition: 'Clear & Sunny',
      impact: `Dry ${tempHigh}°C warmth boosts cold drink velocity; chill leafy greens below 4°C.`,
    };
  }
  if (code === 2 || code === 3) {
    return {
      condition: 'Partly Cloudy',
      impact: `Moderate ${tempHigh}°C / ${humidity}% RH preserves standard cold-chain expiry windows.`,
    };
  }
  return {
    condition: 'Humid & Overcast',
    impact: `Monitor ${humidity}% moisture on fresh bakery and uncovered produce crates.`,
  };
}

function WeatherIcon({ condition }: { condition: string }) {
  const lower = condition.toLowerCase();
  if (lower.includes('rain') || lower.includes('shower')) {
    return <CloudRain className="w-5 h-5 text-[#14532D]" aria-hidden="true" />;
  }
  if (lower.includes('sun') || lower.includes('clear') || lower.includes('hot')) {
    return <Sun className="w-5 h-5 text-[#D97706]" aria-hidden="true" />;
  }
  if (lower.includes('partly') || lower.includes('warm')) {
    return <CloudSun className="w-5 h-5 text-[#14532D]" aria-hidden="true" />;
  }
  return <Cloud className="w-5 h-5 text-[#525E58]" aria-hidden="true" />;
}

interface ExpirySuggestion {
  product: InventoryBatch;
  baselineDays: number;
  adjustedDays: number;
  daysLost: number;
  baselineDateStr: string;
  suggestedDateStr: string;
  riskLevel: 'High Risk' | 'Moderate Impact' | 'Nominal';
  guidance: string;
}

function addDaysFormatted(baseIsoDate: string, daysToAdd: number): string {
  const dt = new Date(`${baseIsoDate}T12:00:00`);
  dt.setDate(dt.getDate() + Math.max(1, Math.round(daysToAdd)));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function computeWeatherExpiry(
  product: InventoryBatch,
  intakeDate: string,
  avgHighC: number,
  avgHumidity: number,
  maxRainChance: number,
  storageMode: 'chilled' | 'ambient'
): ExpirySuggestion {
  // Base ideal shelf life for each product category when freshly received
  const idealBaseDays =
    product.category === 'Bakery'
      ? 3
      : product.category === 'Produce'
        ? Math.max(4, product.expiryDays + 2)
        : product.category === 'Dairy'
          ? Math.max(5, product.expiryDays + 2)
          : product.category === 'Cold Beverage'
            ? 24
            : 120;

  let factor = 1.0;
  const reasons: string[] = [];

  if (product.category === 'Produce') {
    if (avgHighC >= 31) {
      factor -= storageMode === 'ambient' ? 0.36 : 0.18;
      reasons.push(`${avgHighC}°C heat`);
    } else if (avgHighC >= 28) {
      factor -= storageMode === 'ambient' ? 0.22 : 0.1;
      reasons.push(`${avgHighC}°C warmth`);
    }
    if (avgHumidity >= 78) {
      factor -= 0.14;
      reasons.push(`${avgHumidity}% humidity`);
    }
  } else if (product.category === 'Dairy') {
    if (avgHighC >= 30) {
      factor -= storageMode === 'ambient' ? 0.48 : 0.15;
      reasons.push(`${avgHighC}°C thermal load`);
    }
    if (maxRainChance >= 65) {
      factor -= 0.05;
      reasons.push('monsoon transit delay');
    }
  } else if (product.category === 'Bakery') {
    if (avgHumidity >= 75) {
      factor -= storageMode === 'ambient' ? 0.38 : 0.2;
      reasons.push(`${avgHumidity}% mold-risk moisture`);
    }
    if (avgHighC >= 31) {
      factor -= 0.12;
      reasons.push(`${avgHighC}°C warmth`);
    }
  } else if (product.category === 'Cold Beverage') {
    if (avgHighC >= 32 && storageMode === 'ambient') {
      factor -= 0.16;
      reasons.push(`${avgHighC}°C warm storage`);
    }
  } else {
    // Dry Goods
    if (avgHumidity >= 82 && storageMode === 'ambient') {
      factor -= 0.12;
      reasons.push(`${avgHumidity}% damp air`);
    }
  }

  const adjustedDays = Math.max(1, Math.round(idealBaseDays * Math.max(0.35, factor)));
  const daysLost = Math.max(0, idealBaseDays - adjustedDays);

  const riskLevel: ExpirySuggestion['riskLevel'] =
    adjustedDays <= 2 || daysLost >= 2
      ? 'High Risk'
      : daysLost >= 1
        ? 'Moderate Impact'
        : 'Nominal';

  const guidance =
    riskLevel === 'High Risk'
      ? `Shortened by ${daysLost}d (${reasons.join(' + ') || 'warm weather'}). Schedule clearance markdown 24h before suggested expiry.`
      : riskLevel === 'Moderate Impact'
        ? `Trimmed by ${daysLost}d due to ${reasons.join(' & ') || 'local humidity'}. Prioritize FIFO shelf rotation.`
        : `Stable under the current forecast (${avgHighC}°C / ${avgHumidity}% RH). Keep standard cold-chain check.`;

  return {
    product,
    baselineDays: idealBaseDays,
    adjustedDays,
    daysLost,
    baselineDateStr: addDaysFormatted(intakeDate, idealBaseDays),
    suggestedDateStr: addDaysFormatted(intakeDate, adjustedDays),
    riskLevel,
    guidance,
  };
}

export const PlannerMapWeatherView: React.FC<PlannerMapWeatherViewProps> = ({
  inventory,
}) => {
  const [regionId, setRegionId] = useState<string>(PLANNER_WEATHER_REGIONS[0].id);
  const [forecast, setForecast] = useState<WeatherForecastDay[]>(
    PLANNER_WEATHER_REGIONS[0].fallback
  );
  const [weatherSource, setWeatherSource] = useState<'live' | 'regional'>('regional');
  const [loadingWeather, setLoadingWeather] = useState(false);

  // Weather-to-Expiry predictor controls
  const [intakeDate, setIntakeDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [storageMode, setStorageMode] = useState<'chilled' | 'ambient'>('chilled');

  // Fetch the selected shop-network region's 5-day forecast from Open-Meteo.
  useEffect(() => {
    const region =
      PLANNER_WEATHER_REGIONS.find((r) => r.id === regionId) ?? PLANNER_WEATHER_REGIONS[0];
    setForecast(region.fallback);
    setWeatherSource('regional');

    let cancelled = false;
    const fetchLiveWeather = async () => {
      setLoadingWeather(true);
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${region.lat}&longitude=${region.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&hourly=relative_humidity_2m&timezone=Asia%2FKolkata&forecast_days=5`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('Weather unavailable');
        const data = await res.json();
        if (cancelled || !data?.daily?.time) return;

        const days: WeatherForecastDay[] = data.daily.time.map((isoDate: string, idx: number) => {
          const dt = new Date(`${isoDate}T12:00:00`);
          const tempHigh = Math.round(Number(data.daily.temperature_2m_max?.[idx] ?? 31));
          const humidity = Math.round(
            Number(data.hourly?.relative_humidity_2m?.[idx * 24 + 12] ?? 74)
          );
          const decoded = decodeWmoCode(
            Number(data.daily.weather_code?.[idx] ?? 2),
            tempHigh,
            humidity
          );
          return {
            day: dt.toLocaleDateString('en-IN', { weekday: 'short' }),
            date: dt.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
            condition: decoded.condition,
            tempHighC: tempHigh,
            tempLowC: Math.round(Number(data.daily.temperature_2m_min?.[idx] ?? 21)),
            precipChance: Math.round(
              Number(data.daily.precipitation_probability_max?.[idx] ?? 30)
            ),
            humidityPct: humidity,
            windKmh: Math.round(Number(data.daily.wind_speed_10m_max?.[idx] ?? 11)),
            supplyImpact: decoded.impact,
          };
        });
        setForecast(days);
        setWeatherSource('live');
      } catch {
        if (!cancelled) {
          setForecast(region.fallback);
          setWeatherSource('regional');
        }
      } finally {
        if (!cancelled) setLoadingWeather(false);
      }
    };

    fetchLiveWeather();
    return () => {
      cancelled = true;
    };
  }, [regionId]);

  // Weather aggregates driving food expiry predictions
  const weatherStats = useMemo(() => {
    const avgHighC = Math.round(
      forecast.reduce((sum, d) => sum + d.tempHighC, 0) / Math.max(1, forecast.length)
    );
    const avgHumidity = Math.round(
      forecast.reduce((sum, d) => sum + d.humidityPct, 0) / Math.max(1, forecast.length)
    );
    const maxRainChance = Math.max(...forecast.map((d) => d.precipChance), 0);
    return { avgHighC, avgHumidity, maxRainChance };
  }, [forecast]);

  const expirySuggestions = useMemo(() => {
    return inventory.map((product) =>
      computeWeatherExpiry(
        product,
        intakeDate,
        weatherStats.avgHighC,
        weatherStats.avgHumidity,
        weatherStats.maxRainChance,
        storageMode
      )
    );
  }, [inventory, intakeDate, weatherStats, storageMode]);

  const todayWeather = forecast[0];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-mono text-[#14532D]">Demand Planner · S1–S5 Shop Network</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111815] mt-1">
          Nearby supermarket map, 5-day weather forecasting, and product cost graphs
        </h1>
        <p className="text-xs sm:text-sm text-[#525E58] mt-1">
          Plan replenishment across shops S1–S5 with five-day weather forecasts and weather-aware
          expiry guidance. Product cost and wastage graphs are available in Product Graphs.
        </p>
      </div>

      <section className="rounded-2xl border border-[#E4E8E5] bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-semibold text-[#111815]">Shop Network</h2>
        <p className="text-xs text-[#525E58] mt-1">
          Select a shop ID at sign-in to open its branch workspace.
        </p>
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {['S1', 'S2', 'S3', 'S4', 'S5'].map((shopId) => (
            <div key={shopId} className="rounded-xl border border-[#E4E8E5] bg-[#FAFAFA] p-4">
              <p className="font-mono text-lg font-semibold text-[#14532D]">{shopId}</p>
              <p className="text-xs text-[#525E58] mt-1">Connected shop</p>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 3: WEATHER FORECAST + WEATHER-DRIVEN FOOD EXPIRY DATE SUGGESTIONS */}
      <section className="rounded-2xl border border-[#E4E8E5] bg-white p-5 sm:p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E4E8E5]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111815]">
              5-Day Weather Forecast &amp; Food Expiry Predictor
            </h2>
            <p className="text-xs text-[#525E58] mt-0.5">
              {loadingWeather
                ? 'Refreshing regional weather forecast...'
                : weatherSource === 'live'
                  ? 'Live weather forecast automatically adjusting suggested food expiry dates'
                  : 'Regional weather forecast automatically adjusting suggested food expiry dates'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F5F4] border border-[#E4E8E5] overflow-x-auto">
            {PLANNER_WEATHER_REGIONS.map((region) => (
              <button
                key={region.id}
                type="button"
                onClick={() => setRegionId(region.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  regionId === region.id
                    ? 'bg-white text-[#111815] shadow-xs'
                    : 'text-[#525E58] hover:text-[#111815]'
                }`}
              >
                {region.label}
              </button>
            ))}
          </div>
        </div>

        {/* Today's Weather Summary Bar */}
        {todayWeather && (
          <div className="p-4 rounded-xl bg-[#F3F5F4] border border-[#E4E8E5] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <WeatherIcon condition={todayWeather.condition} />
              <div>
                <p className="text-xs font-mono text-[#525E58]">
                  Today ({todayWeather.date}) · {todayWeather.condition}
                </p>
                <p className="text-sm font-semibold text-[#111815] mt-0.5">
                  {todayWeather.supplyImpact}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs font-mono tabular-nums text-[#111815] shrink-0">
              <span>
                <strong>{todayWeather.tempHighC}°C</strong> / {todayWeather.tempLowC}°C
              </span>
              <span className="inline-flex items-center gap-1 text-[#525E58]">
                <Droplets className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
                {todayWeather.humidityPct}% RH · {todayWeather.precipChance}% rain
              </span>
              <span className="inline-flex items-center gap-1 text-[#525E58]">
                <Wind className="w-3.5 h-3.5 text-[#525E58]" aria-hidden="true" />
                {todayWeather.windKmh} km/h
              </span>
            </div>
          </div>
        )}

        {/* 5-Day Forecast Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {forecast.map((day) => (
            <div
              key={`${day.day}-${day.date}`}
              className="rounded-xl border border-[#E4E8E5] bg-[#FAFAFA] p-4 flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-display text-sm font-bold text-[#111815]">{day.day}</p>
                    <p className="text-xs font-mono text-[#525E58]">{day.date}</p>
                  </div>
                  <WeatherIcon condition={day.condition} />
                </div>

                <p className="font-mono text-lg font-semibold text-[#111815] tabular-nums mt-3">
                  {day.tempHighC}°C{' '}
                  <span className="text-xs font-normal text-[#525E58]">/ {day.tempLowC}°C</span>
                </p>
                <p className="text-xs text-[#525E58] mt-0.5">{day.condition}</p>

                <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-[#525E58] tabular-nums">
                  <span>Rain {day.precipChance}%</span>
                  <span>Hum {day.humidityPct}%</span>
                </div>
              </div>

              <p className="pt-2.5 border-t border-[#E4E8E5] text-xs text-[#111815] leading-relaxed">
                {day.supplyImpact}
              </p>
            </div>
          ))}
        </div>

        {/* WEATHER-ADJUSTED FOOD EXPIRY DATE SUGGESTIONS */}
        <div className="pt-6 border-t border-[#E4E8E5] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-[#14532D] inline-flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Calculated from 5-day avg: {weatherStats.avgHighC}°C · {weatherStats.avgHumidity}%
                  RH
                </span>
              </p>
              <h3 className="font-display text-lg font-bold text-[#111815] mt-1">
                Suggested Food Expiry Dates Based on Weather
              </h3>
              <p className="text-xs text-[#525E58] mt-0.5">
                Compare standard shelf life against weather-adjusted expiry dates under local
                temperature &amp; humidity conditions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label
                  htmlFor="intake-date"
                  className="block text-[11px] font-medium text-[#525E58] mb-1"
                >
                  Batch Intake Date
                </label>
                <input
                  id="intake-date"
                  type="date"
                  value={intakeDate}
                  onChange={(e) => setIntakeDate(e.target.value)}
                  className="px-3 py-1.5 min-h-[38px] rounded-lg border border-[#D4DCD7] bg-white text-xs font-mono text-[#111815]"
                />
              </div>

              <div>
                <span className="block text-[11px] font-medium text-[#525E58] mb-1">
                  Display / Storage Mode
                </span>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F3F5F4] border border-[#E4E8E5]">
                  <button
                    type="button"
                    onClick={() => setStorageMode('chilled')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      storageMode === 'chilled'
                        ? 'bg-white text-[#111815] shadow-xs'
                        : 'text-[#525E58] hover:text-[#111815]'
                    }`}
                  >
                    Chilled (3°C)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStorageMode('ambient')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      storageMode === 'ambient'
                        ? 'bg-white text-[#111815] shadow-xs'
                        : 'text-[#525E58] hover:text-[#111815]'
                    }`}
                  >
                    Ambient Shelf
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Desktop Table of Weather-Suggested Expiry Dates */}
          <div className="hidden md:block rounded-xl border border-[#E4E8E5] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAFAFA] border-b border-[#E4E8E5] text-xs font-semibold text-[#525E58]">
                  <th className="py-3 px-4">Product / Category</th>
                  <th className="py-3 px-4">Standard Expiry</th>
                  <th className="py-3 px-4">Weather-Suggested Expiry</th>
                  <th className="py-3 px-4">Weather Impact</th>
                  <th className="py-3 px-4">Recommended Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E8E5] text-xs sm:text-sm">
                {expirySuggestions.map((row) => (
                  <tr key={row.product.id} className="hover:bg-[#FAFAFA]">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#111815]">{row.product.name}</p>
                      <p className="text-xs font-mono text-[#525E58]">
                        {row.product.sku} · {row.product.category}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#525E58] whitespace-nowrap">
                      {row.baselineDateStr} ({row.baselineDays}d)
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                      <strong className="text-[#111815]">{row.suggestedDateStr}</strong>
                      <span className="block text-xs text-[#525E58]">
                        {row.adjustedDays}d usable
                        {row.daysLost > 0 ? ` (−${row.daysLost}d)` : ' (full life)'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                      <span
                        className={
                          row.riskLevel === 'High Risk'
                            ? 'text-[#DC2626]'
                            : row.riskLevel === 'Moderate Impact'
                              ? 'text-[#D97706]'
                              : 'text-[#16A34A]'
                        }
                      >
                        {row.riskLevel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#525E58] max-w-[280px]">
                      {row.guidance}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List of Weather-Suggested Expiry Dates */}
          <div className="md:hidden space-y-3">
            {expirySuggestions.map((row) => (
              <div
                key={row.product.id}
                className="rounded-xl border border-[#E4E8E5] bg-[#FAFAFA] p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#111815]">{row.product.name}</p>
                    <p className="text-xs font-mono text-[#525E58]">{row.product.category}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      row.riskLevel === 'High Risk'
                        ? 'text-[#DC2626]'
                        : row.riskLevel === 'Moderate Impact'
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]'
                    }`}
                  >
                    {row.riskLevel}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E4E8E5] text-xs font-mono tabular-nums">
                  <div>
                    <span className="block text-[#525E58]">Standard</span>
                    <span>{row.baselineDateStr}</span>
                  </div>
                  <div>
                    <span className="block text-[#525E58]">Weather-Suggested</span>
                    <strong className="text-[#14532D]">
                      {row.suggestedDateStr} ({row.adjustedDays}d)
                    </strong>
                  </div>
                </div>
                <p className="text-xs text-[#525E58] leading-relaxed">{row.guidance}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
