import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { forkJoin, map, shareReplay, Observable } from 'rxjs';
import { Country } from '../models/countries.model';

interface CountryOverride {
  alpha2_code: string;
  name: string;
  short_name: string;
  updated_population: number;
}

// Fixes for facts the countries.dev API gets wrong or leaves out (keyed by alpha2 code;
// borders use alpha3 codes). `borders` replaces the list, `addBorders` extends it.
const DATA_CORRECTIONS: Record<string, { capital?: string; borders?: string[]; addBorders?: string[] }> = {
  LK: { borders: [] },                       // Sri Lanka is an island (API lists India)
  SM: { capital: 'San Marino' },             // API: "City of San Marino"
  MF: { borders: ['SXM'] },                  // Saint Martin shares its island with Sint Maarten
  SX: { borders: ['MAF'] },
  FR: { addBorders: ['BRA', 'SUR', 'SXM'] }, // overseas borders: French Guiana, Saint Martin
  BR: { addBorders: ['FRA'] },
  SR: { addBorders: ['FRA'] },
};

@Injectable({ providedIn: 'root' })
export class CountriesService {
  private _httpClient = inject(HttpClient);

  private _apiUrl = 'https://countries.dev';
  private _overridesUrl = 'updated_countries.json';

  // Cache the overrides so we don't refetch the static file on every call.
  private _overrides$: Observable<Map<string, CountryOverride>> =
    this._httpClient.get<CountryOverride[]>(this._overridesUrl).pipe(
      map((overrides) => new Map(overrides.map((o) => [o.alpha2_code, o]))),
      shareReplay(1)
    );

  private _applyOverride(country: Country, overrides: Map<string, CountryOverride>): Country {
    country = this._applyCorrections(country);
    const override = overrides.get(country.alpha2Code);
    if (!override) return country;

    return {
      ...country,
      name: override.short_name || override.name || country.name,
      population: override.updated_population ?? country.population,
    };
  }

  private _applyCorrections(country: Country): Country {
    const fix = DATA_CORRECTIONS[country.alpha2Code];
    if (!fix) return country;

    const fixed: Country = { ...country };
    if (fix.capital) fixed.capital = fix.capital;
    if (fix.borders) fixed.borders = [...fix.borders];
    if (fix.addBorders) fixed.borders = [...new Set([...(country.borders ?? []), ...fix.addBorders])];
    return fixed;
  }

  public getCountryByAlphaCode(countryCode: string) {
    return forkJoin([
      this._httpClient.get<Country>(`${this._apiUrl}/alpha/${countryCode}`),
      this._overrides$,
    ]).pipe(map(([country, overrides]) => this._applyOverride(country, overrides)));
  }

  public getAllCountries() {
    return forkJoin([
      this._httpClient.get<Country[]>(`${this._apiUrl}/countries`),
      this._overrides$,
    ]).pipe(
      map(([countries, overrides]) =>
        countries.map((c) => this._applyOverride(c, overrides))
      )
    );
  }
}