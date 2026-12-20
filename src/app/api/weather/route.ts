import { NextResponse } from 'next/server';
import type {
  StudyRoomWeatherCondition,
  StudyRoomWeatherData,
} from '../../../components/study-room/types';

function mapOpenWeatherCondition(weatherId: number): StudyRoomWeatherCondition {
  if (weatherId >= 200 && weatherId < 300) return 'thunder';
  if (weatherId >= 300 && weatherId < 400) return 'drizzle';
  if (weatherId >= 500 && weatherId < 600) return 'rain';
  if (weatherId >= 600 && weatherId < 700) return 'snow';
  if (weatherId >= 700 && weatherId < 800) return 'mist';
  if (weatherId === 800) return 'clear';
  return 'clouds';
}

interface OpenWeatherResponse {
  name?: string;
  weather?: Array<{ id?: number; description?: string }>;
  main?: { temp?: number };
  clouds?: { all?: number };
  wind?: { speed?: number };
  sys?: { sunrise?: number; sunset?: number };
}

export async function GET() {
  const apiKey = process.env.OPENWEATHER_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { available: false, reason: 'missing_api_key' },
      { status: 200 }
    );
  }

  const city = process.env.OPENWEATHER_CITY?.trim();
  const lat = process.env.OPENWEATHER_LAT?.trim() || '35.6762';
  const lon = process.env.OPENWEATHER_LON?.trim() || '139.6503';

  const url = new URL('https://api.openweathermap.org/data/2.5/weather');
  if (city) {
    url.searchParams.set('q', city);
  } else {
    url.searchParams.set('lat', lat);
    url.searchParams.set('lon', lon);
  }
  url.searchParams.set('appid', apiKey);
  url.searchParams.set('units', 'metric');
  url.searchParams.set('lang', 'ja');

  try {
    const res = await fetch(url.toString(), {
      next: { revalidate: 600 },
    });
    if (!res.ok) {
      return NextResponse.json(
        { available: false, reason: `upstream_${res.status}` },
        { status: 200 }
      );
    }

    const json = (await res.json()) as OpenWeatherResponse;
    const primary = json.weather?.[0];
    const nowSec = Math.floor(Date.now() / 1000);

    const payload: StudyRoomWeatherData = {
      available: true,
      cityName: json.name || city || '東京',
      condition: mapOpenWeatherCondition(primary?.id ?? 800),
      description: primary?.description || '',
      tempC: Math.round(json.main?.temp ?? 0),
      cloudsPct: Math.max(0, Math.min(100, Math.round(json.clouds?.all ?? 0))),
      windSpeedMs: Math.round((json.wind?.speed ?? 0) * 10) / 10,
      sunrise: json.sys?.sunrise ?? 0,
      sunset: json.sys?.sunset ?? 0,
      fetchedAt: nowSec,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200',
      },
    });
  } catch {
    return NextResponse.json(
      { available: false, reason: 'fetch_error' },
      { status: 200 }
    );
  }
}
