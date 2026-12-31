/**
 * Free city-only weather & daylight forecast via Open-Meteo (no API key, no street address needed).
 */

export interface CityDayForecast {
  city: string;
  date: string;
  temp_max_c: number;
  temp_min_c: number;
  precip_prob_max: number;
  wind_max_kmh: number;
  sunrise: string;
  sunset: string;
}

export async function fetchCityForecast(city: string, dateIso: string, fetchFn: typeof fetch = fetch): Promise<CityDayForecast | null> {
  if (!city.trim()) return null;
  try {
    const geoRes = await fetchFn(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`
    );
    if (!geoRes.ok) return null;
    const geo = (await geoRes.json()) as { results?: Array<{ latitude: number; longitude: number; name: string }> };
    const place = geo.results?.[0];
    if (!place) return null;

    const wxRes = await fetchFn(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset&timezone=auto&start_date=${dateIso}&end_date=${dateIso}`
    );
    if (!wxRes.ok) return null;
    const wx = (await wxRes.json()) as {
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
        wind_speed_10m_max?: number[];
        sunrise?: string[];
        sunset?: string[];
      };
    };
    if (!wx.daily?.temperature_2m_max?.length) return null;
    return {
      city: place.name,
      date: dateIso,
      temp_max_c: wx.daily.temperature_2m_max[0],
      temp_min_c: wx.daily.temperature_2m_min?.[0] ?? wx.daily.temperature_2m_max[0],
      precip_prob_max: wx.daily.precipitation_probability_max?.[0] ?? 0,
      wind_max_kmh: wx.daily.wind_speed_10m_max?.[0] ?? 0,
      sunrise: wx.daily.sunrise?.[0] ?? '',
      sunset: wx.daily.sunset?.[0] ?? '',
    };
  } catch {
    return null;
  }
}
