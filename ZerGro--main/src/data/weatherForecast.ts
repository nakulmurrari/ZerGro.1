import { PLANNER_WEATHER_REGIONS } from './seedData';
import type { WeatherForecastDay } from '../types/zergro';

interface OpenMeteoResponse {
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    wind_speed_10m_max?: number[];
  };
  hourly?: {
    relative_humidity_2m?: number[];
  };
}

export interface PlannerWeatherSnapshot {
  currentDate: string;
  forecast: WeatherForecastDay[];
  source: 'live' | 'regional';
}

function getCoimbatoreDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weatherLabels(isoDate: string): Pick<WeatherForecastDay, 'day' | 'date'> {
  const date = new Date(`${isoDate}T12:00:00Z`);
  return {
    day: date.toLocaleDateString('en-IN', {
      weekday: 'short',
      timeZone: 'Asia/Kolkata',
    }),
    date: date.toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
      timeZone: 'Asia/Kolkata',
    }),
  };
}

function decodeWmoCode(
  code: number,
  tempHigh: number,
  humidity: number,
): Pick<WeatherForecastDay, 'condition' | 'supplyImpact'> {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      condition: 'Rain Showers',
      supplyImpact: `High humidity (${humidity}%) shortens bakery & leafy greens shelf life by 1–1.5 days.`,
    };
  }
  if (tempHigh >= 32) {
    return {
      condition: code <= 1 ? 'Hot & Sunny' : 'Warm & Humid',
      supplyImpact: `Peak ${tempHigh}°C heat accelerates produce ripening; move expiry forward by 1–2 days.`,
    };
  }
  if (code === 0 || code === 1) {
    return {
      condition: 'Clear & Sunny',
      supplyImpact: `Dry ${tempHigh}°C warmth boosts cold drink velocity; chill leafy greens below 4°C.`,
    };
  }
  if (code === 2 || code === 3) {
    return {
      condition: 'Partly Cloudy',
      supplyImpact: `Moderate ${tempHigh}°C / ${humidity}% RH preserves standard cold-chain expiry windows.`,
    };
  }
  return {
    condition: 'Humid & Overcast',
    supplyImpact: `Monitor ${humidity}% moisture on fresh bakery and uncovered produce crates.`,
  };
}

function regionalFallback(
  region: (typeof PLANNER_WEATHER_REGIONS)[number],
  currentDate: string,
): WeatherForecastDay[] {
  return region.fallback.map((day, index) => {
    const isoDate = addDays(currentDate, index);
    return { ...day, ...weatherLabels(isoDate), isoDate };
  });
}

export async function loadPlannerWeatherForecast(
  regionId = PLANNER_WEATHER_REGIONS[0].id,
): Promise<PlannerWeatherSnapshot> {
  const region =
    PLANNER_WEATHER_REGIONS.find((item) => item.id === regionId) ??
    PLANNER_WEATHER_REGIONS[0];
  const currentDate = getCoimbatoreDate();
  const fallback = regionalFallback(region, currentDate);
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(region.lat),
    longitude: String(region.lon),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    hourly: 'relative_humidity_2m',
    timezone: 'Asia/Kolkata',
    forecast_days: '5',
  }).toString();

  try {
    const response = await fetch(url);
    if (!response.ok) {
      return { currentDate, forecast: fallback, source: 'regional' };
    }

    const data = (await response.json()) as OpenMeteoResponse;
    const dates = data.daily?.time;
    if (!dates?.length) {
      return { currentDate, forecast: fallback, source: 'regional' };
    }

    const forecast = dates.map((isoDate, index): WeatherForecastDay => {
      const tempHigh = Math.round(data.daily?.temperature_2m_max?.[index] ?? 31);
      const humidity = Math.round(
        data.hourly?.relative_humidity_2m?.[index * 24 + 12] ?? 74,
      );
      const decoded = decodeWmoCode(
        data.daily?.weather_code?.[index] ?? 2,
        tempHigh,
        humidity,
      );
      return {
        ...weatherLabels(isoDate),
        isoDate,
        condition: decoded.condition,
        tempHighC: tempHigh,
        tempLowC: Math.round(data.daily?.temperature_2m_min?.[index] ?? 21),
        precipChance: Math.round(
          data.daily?.precipitation_probability_max?.[index] ?? 30,
        ),
        humidityPct: humidity,
        windKmh: Math.round(data.daily?.wind_speed_10m_max?.[index] ?? 11),
        supplyImpact: decoded.supplyImpact,
      };
    });

    return { currentDate: dates[0], forecast, source: 'live' };
  } catch {
    return { currentDate, forecast: fallback, source: 'regional' };
  }
}
