export interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
  pdfPrefix: string;
  flagCountryCode: string;
  primaryCountry: string;
  countries: string[];
  decimals: number;
  popular?: boolean;
}

type RawCurrencyTuple = [
  code: string,
  name: string,
  symbol: string,
  pdfPrefix: string,
  flagCountryCode: string,
  primaryCountry: string,
  countries: string[],
  decimals?: number,
  popular?: boolean,
];

/**
 * Comprehensive ISO 4217 world currency catalog covering all countries in COUNTRIES.
 * Popular international study, travel, and remittance currencies are prioritized first.
 */
const RAW_CURRENCIES: RawCurrencyTuple[] = [
  // Popular / Priority Currencies
  ['MYR', 'Malaysian Ringgit', 'RM', 'RM', 'MY', 'Malaysia', ['Malaysia'], 2, true],
  ['USD', 'US Dollar', '$', '$', 'US', 'United States', ['United States', 'USA', 'Ecuador', 'El Salvador', 'Marshall Islands', 'Micronesia', 'Palau', 'Panama', 'Timor-Leste'], 2, true],
  ['EUR', 'Euro', '€', 'EUR', 'EU', 'Eurozone', ['Eurozone', 'Austria', 'Belgium', 'Croatia', 'Cyprus', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Portugal', 'Slovakia', 'Slovenia', 'Spain', 'Andorra', 'Monaco', 'Montenegro', 'San Marino', 'Vatican City'], 2, true],
  ['GBP', 'British Pound', '£', 'GBP', 'GB', 'United Kingdom', ['United Kingdom', 'UK', 'England', 'Great Britain'], 2, true],
  ['BDT', 'Bangladeshi Taka', '৳', 'BDT', 'BD', 'Bangladesh', ['Bangladesh'], 2, true],
  ['SAR', 'Saudi Riyal', 'SAR', 'SAR', 'SA', 'Saudi Arabia', ['Saudi Arabia', 'KSA'], 2, true],
  ['AED', 'UAE Dirham', 'AED', 'AED', 'AE', 'United Arab Emirates', ['United Arab Emirates', 'UAE', 'Dubai', 'Abu Dhabi'], 2, true],
  ['INR', 'Indian Rupee', '₹', 'INR', 'IN', 'India', ['India'], 2, true],
  ['SGD', 'Singapore Dollar', 'S$', 'S$', 'SG', 'Singapore', ['Singapore'], 2, true],
  ['CAD', 'Canadian Dollar', 'C$', 'C$', 'CA', 'Canada', ['Canada'], 2, true],
  ['AUD', 'Australian Dollar', 'A$', 'A$', 'AU', 'Australia', ['Australia', 'Kiribati', 'Nauru', 'Tuvalu'], 2, true],
  ['CNY', 'Chinese Yuan', '¥', 'CNY', 'CN', 'China', ['China'], 2, true],
  ['JPY', 'Japanese Yen', '¥', 'JPY', 'JP', 'Japan', ['Japan'], 0, true],
  ['KRW', 'South Korean Won', '₩', 'KRW', 'KR', 'South Korea', ['South Korea', 'Korea'], 0, true],
  ['RUB', 'Russian Ruble', '₽', 'RUB', 'RU', 'Russia', ['Russia'], 2, true],
  ['QAR', 'Qatari Riyal', 'QAR', 'QAR', 'QA', 'Qatar', ['Qatar'], 2, true],
  ['KWD', 'Kuwaiti Dinar', 'KWD', 'KWD', 'KW', 'Kuwait', ['Kuwait'], 3, true],
  ['OMR', 'Omani Rial', 'OMR', 'OMR', 'OM', 'Oman', ['Oman'], 3, true],
  ['BHD', 'Bahraini Dinar', 'BHD', 'BHD', 'BH', 'Bahrain', ['Bahrain'], 3, true],
  ['THB', 'Thai Baht', '฿', 'THB', 'TH', 'Thailand', ['Thailand'], 2, true],
  ['TRY', 'Turkish Lira', '₺', 'TRY', 'TR', 'Turkey', ['Turkey'], 2, true],
  ['CHF', 'Swiss Franc', 'CHF', 'CHF', 'CH', 'Switzerland', ['Switzerland', 'Liechtenstein'], 2, true],
  ['NZD', 'New Zealand Dollar', 'NZ$', 'NZ$', 'NZ', 'New Zealand', ['New Zealand'], 2, true],
  ['HKD', 'Hong Kong Dollar', 'HK$', 'HK$', 'HK', 'Hong Kong', ['Hong Kong'], 2, true],

  // All Other World Currencies (Alphabetical by ISO 4217 Code)
  ['AFN', 'Afghan Afghani', '؋', 'AFN', 'AF', 'Afghanistan', ['Afghanistan'], 2],
  ['ALL', 'Albanian Lek', 'L', 'ALL', 'AL', 'Albania', ['Albania'], 2],
  ['AMD', 'Armenian Dram', '֏', 'AMD', 'AM', 'Armenia', ['Armenia'], 2],
  ['AOA', 'Angolan Kwanza', 'Kz', 'AOA', 'AO', 'Angola', ['Angola'], 2],
  ['ARS', 'Argentine Peso', '$', 'ARS', 'AR', 'Argentina', ['Argentina'], 2],
  ['AZN', 'Azerbaijani Manat', '₼', 'AZN', 'AZ', 'Azerbaijan', ['Azerbaijan'], 2],
  ['BAM', 'Bosnia-Herzegovina Mark', 'KM', 'BAM', 'BA', 'Bosnia and Herzegovina', ['Bosnia and Herzegovina'], 2],
  ['BBD', 'Barbadian Dollar', 'Bds$', 'BBD', 'BB', 'Barbados', ['Barbados'], 2],
  ['BGN', 'Bulgarian Lev', 'лв', 'BGN', 'BG', 'Bulgaria', ['Bulgaria'], 2],
  ['BIF', 'Burundian Franc', 'FBu', 'BIF', 'BI', 'Burundi', ['Burundi'], 0],
  ['BND', 'Brunei Dollar', 'B$', 'BND', 'BN', 'Brunei', ['Brunei'], 2],
  ['BOB', 'Bolivian Boliviano', 'Bs.', 'BOB', 'BO', 'Bolivia', ['Bolivia'], 2],
  ['BRL', 'Brazilian Real', 'R$', 'BRL', 'BR', 'Brazil', ['Brazil'], 2],
  ['BSD', 'Bahamian Dollar', 'B$', 'BSD', 'BS', 'Bahamas', ['Bahamas'], 2],
  ['BTN', 'Bhutanese Ngultrum', 'Nu.', 'BTN', 'BT', 'Bhutan', ['Bhutan'], 2],
  ['BWP', 'Botswana Pula', 'P', 'BWP', 'BW', 'Botswana', ['Botswana'], 2],
  ['BYN', 'Belarusian Ruble', 'Br', 'BYN', 'BY', 'Belarus', ['Belarus'], 2],
  ['BZD', 'Belize Dollar', 'BZ$', 'BZD', 'BZ', 'Belize', ['Belize'], 2],
  ['CDF', 'Congolese Franc', 'FC', 'CDF', 'CD', 'Congo (DRC)', ['Congo (DRC)'], 2],
  ['CLP', 'Chilean Peso', '$', 'CLP', 'CL', 'Chile', ['Chile'], 0],
  ['COP', 'Colombian Peso', '$', 'COP', 'CO', 'Colombia', ['Colombia'], 2],
  ['CRC', 'Costa Rican Colon', '₡', 'CRC', 'CR', 'Costa Rica', ['Costa Rica'], 2],
  ['CUP', 'Cuban Peso', '$', 'CUP', 'CU', 'Cuba', ['Cuba'], 2],
  ['CVE', 'Cape Verdean Escudo', 'Esc', 'CVE', 'CV', 'Cabo Verde', ['Cabo Verde'], 2],
  ['CZK', 'Czech Koruna', 'Kč', 'CZK', 'CZ', 'Czechia', ['Czechia', 'Czech Republic'], 2],
  ['DJF', 'Djiboutian Franc', 'Fdj', 'DJF', 'DJ', 'Djibouti', ['Djibouti'], 0],
  ['DKK', 'Danish Krone', 'kr', 'DKK', 'DK', 'Denmark', ['Denmark'], 2],
  ['DOP', 'Dominican Peso', 'RD$', 'DOP', 'DO', 'Dominican Republic', ['Dominican Republic'], 2],
  ['DZD', 'Algerian Dinar', 'DZD', 'DZD', 'DZ', 'Algeria', ['Algeria'], 2],
  ['EGP', 'Egyptian Pound', 'E£', 'EGP', 'EG', 'Egypt', ['Egypt'], 2],
  ['ERN', 'Eritrean Nakfa', 'Nfk', 'ERN', 'ER', 'Eritrea', ['Eritrea'], 2],
  ['ETB', 'Ethiopian Birr', 'Br', 'ETB', 'ET', 'Ethiopia', ['Ethiopia'], 2],
  ['FJD', 'Fijian Dollar', 'FJ$', 'FJD', 'FJ', 'Fiji', ['Fiji'], 2],
  ['GEL', 'Georgian Lari', '₾', 'GEL', 'GE', 'Georgia', ['Georgia'], 2],
  ['GHS', 'Ghanaian Cedi', '₵', 'GHS', 'GH', 'Ghana', ['Ghana'], 2],
  ['GMD', 'Gambian Dalasi', 'D', 'GMD', 'GM', 'Gambia', ['Gambia'], 2],
  ['GNF', 'Guinean Franc', 'FG', 'GNF', 'GN', 'Guinea', ['Guinea'], 0],
  ['GTQ', 'Guatemalan Quetzal', 'Q', 'GTQ', 'GT', 'Guatemala', ['Guatemala'], 2],
  ['GYD', 'Guyanese Dollar', 'G$', 'GYD', 'GY', 'Guyana', ['Guyana'], 2],
  ['HNL', 'Honduran Lempira', 'L', 'HNL', 'HN', 'Honduras', ['Honduras'], 2],
  ['HTG', 'Haitian Gourde', 'G', 'HTG', 'HT', 'Haiti', ['Haiti'], 2],
  ['HUF', 'Hungarian Forint', 'Ft', 'HUF', 'HU', 'Hungary', ['Hungary'], 2],
  ['IDR', 'Indonesian Rupiah', 'Rp', 'IDR', 'ID', 'Indonesia', ['Indonesia'], 0],
  ['ILS', 'Israeli New Shekel', '₪', 'ILS', 'IL', 'Israel', ['Israel', 'Palestine'], 2],
  ['IQD', 'Iraqi Dinar', 'IQD', 'IQD', 'IQ', 'Iraq', ['Iraq'], 3],
  ['IRR', 'Iranian Rial', 'IRR', 'IRR', 'IR', 'Iran', ['Iran'], 2],
  ['ISK', 'Icelandic Krona', 'kr', 'ISK', 'IS', 'Iceland', ['Iceland'], 0],
  ['JMD', 'Jamaican Dollar', 'J$', 'JMD', 'JM', 'Jamaica', ['Jamaica'], 2],
  ['JOD', 'Jordanian Dinar', 'JOD', 'JOD', 'JO', 'Jordan', ['Jordan'], 3],
  ['KES', 'Kenyan Shilling', 'KSh', 'KES', 'KE', 'Kenya', ['Kenya'], 2],
  ['KGS', 'Kyrgyzstani Som', 'KGS', 'KGS', 'KG', 'Kyrgyzstan', ['Kyrgyzstan'], 2],
  ['KHR', 'Cambodian Riel', '៛', 'KHR', 'KH', 'Cambodia', ['Cambodia'], 2],
  ['KMF', 'Comorian Franc', 'CF', 'KMF', 'KM', 'Comoros', ['Comoros'], 0],
  ['KPW', 'North Korean Won', '₩', 'KPW', 'KP', 'North Korea', ['North Korea'], 2],
  ['KZT', 'Kazakhstani Tenge', '₸', 'KZT', 'KZ', 'Kazakhstan', ['Kazakhstan'], 2],
  ['LAK', 'Lao Kip', '₭', 'LAK', 'LA', 'Laos', ['Laos'], 2],
  ['LBP', 'Lebanese Pound', 'L£', 'LBP', 'LB', 'Lebanon', ['Lebanon'], 2],
  ['LKR', 'Sri Lankan Rupee', 'Rs', 'LKR', 'LK', 'Sri Lanka', ['Sri Lanka'], 2],
  ['LRD', 'Liberian Dollar', 'L$', 'LRD', 'LR', 'Liberia', ['Liberia'], 2],
  ['LSL', 'Lesotho Loti', 'L', 'LSL', 'LS', 'Lesotho', ['Lesotho'], 2],
  ['LYD', 'Libyan Dinar', 'LYD', 'LYD', 'LY', 'Libya', ['Libya'], 3],
  ['MAD', 'Moroccan Dirham', 'MAD', 'MAD', 'MA', 'Morocco', ['Morocco'], 2],
  ['MDL', 'Moldovan Leu', 'L', 'MDL', 'MD', 'Moldova', ['Moldova'], 2],
  ['MGA', 'Malagasy Ariary', 'Ar', 'MGA', 'MG', 'Madagascar', ['Madagascar'], 2],
  ['MKD', 'Macedonian Denar', 'MKD', 'MKD', 'MK', 'North Macedonia', ['North Macedonia'], 2],
  ['MMK', 'Myanmar Kyat', 'K', 'MMK', 'MM', 'Myanmar', ['Myanmar'], 2],
  ['MNT', 'Mongolian Tugrik', '₮', 'MNT', 'MN', 'Mongolia', ['Mongolia'], 2],
  ['MOP', 'Macanese Pataca', 'MOP$', 'MOP', 'MO', 'Macau', ['Macau'], 2],
  ['MRU', 'Mauritanian Ouguiya', 'UM', 'MRU', 'MR', 'Mauritania', ['Mauritania'], 2],
  ['MUR', 'Mauritian Rupee', 'Rs', 'MUR', 'MU', 'Mauritius', ['Mauritius'], 2],
  ['MVR', 'Maldivian Rufiyaa', 'Rf', 'MVR', 'MV', 'Maldives', ['Maldives'], 2],
  ['MWK', 'Malawian Kwacha', 'MK', 'MWK', 'MW', 'Malawi', ['Malawi'], 2],
  ['MXN', 'Mexican Peso', 'MX$', 'MXN', 'MX', 'Mexico', ['Mexico'], 2],
  ['MZN', 'Mozambican Metical', 'MT', 'MZN', 'MZ', 'Mozambique', ['Mozambique'], 2],
  ['NAD', 'Namibian Dollar', 'N$', 'NAD', 'NA', 'Namibia', ['Namibia'], 2],
  ['NGN', 'Nigerian Naira', '₦', 'NGN', 'NG', 'Nigeria', ['Nigeria'], 2],
  ['NIO', 'Nicaraguan Cordoba', 'C$', 'NIO', 'NI', 'Nicaragua', ['Nicaragua'], 2],
  ['NOK', 'Norwegian Krone', 'kr', 'NOK', 'NO', 'Norway', ['Norway'], 2],
  ['NPR', 'Nepalese Rupee', 'Rs', 'NPR', 'NP', 'Nepal', ['Nepal'], 2],
  ['PEN', 'Peruvian Sol', 'S/', 'PEN', 'PE', 'Peru', ['Peru'], 2],
  ['PGK', 'Papua New Guinean Kina', 'K', 'PGK', 'PG', 'Papua New Guinea', ['Papua New Guinea'], 2],
  ['PHP', 'Philippine Peso', '₱', 'PHP', 'PH', 'Philippines', ['Philippines'], 2],
  ['PKR', 'Pakistani Rupee', 'Rs', 'PKR', 'PK', 'Pakistan', ['Pakistan'], 2],
  ['PLN', 'Polish Zloty', 'zł', 'PLN', 'PL', 'Poland', ['Poland'], 2],
  ['PYG', 'Paraguayan Guarani', '₲', 'PYG', 'PY', 'Paraguay', ['Paraguay'], 0],
  ['RON', 'Romanian Leu', 'lei', 'RON', 'RO', 'Romania', ['Romania'], 2],
  ['RSD', 'Serbian Dinar', 'RSD', 'RSD', 'RS', 'Serbia', ['Serbia'], 2],
  ['RWF', 'Rwandan Franc', 'FRw', 'RWF', 'RW', 'Rwanda', ['Rwanda'], 0],
  ['SBD', 'Solomon Islands Dollar', 'SI$', 'SBD', 'SB', 'Solomon Islands', ['Solomon Islands'], 2],
  ['SCR', 'Seychellois Rupee', 'SR', 'SCR', 'SC', 'Seychelles', ['Seychelles'], 2],
  ['SDG', 'Sudanese Pound', 'SDG', 'SDG', 'SD', 'Sudan', ['Sudan'], 2],
  ['SEK', 'Swedish Krona', 'kr', 'SEK', 'SE', 'Sweden', ['Sweden'], 2],
  ['SLE', 'Sierra Leonean Leone', 'Le', 'SLE', 'SL', 'Sierra Leone', ['Sierra Leone'], 2],
  ['SOS', 'Somali Shilling', 'Sh', 'SOS', 'SO', 'Somalia', ['Somalia'], 2],
  ['SRD', 'Surinamese Dollar', 'SR$', 'SRD', 'SR', 'Suriname', ['Suriname'], 2],
  ['SSP', 'South Sudanese Pound', 'SSP', 'SSP', 'SS', 'South Sudan', ['South Sudan'], 2],
  ['STN', 'Sao Tome & Principe Dobra', 'Db', 'STN', 'ST', 'Sao Tome and Principe', ['Sao Tome and Principe'], 2],
  ['SYP', 'Syrian Pound', 'SYP', 'SYP', 'SY', 'Syria', ['Syria'], 2],
  ['SZL', 'Swazi Lilangeni', 'E', 'SZL', 'SZ', 'Eswatini', ['Eswatini'], 2],
  ['TJS', 'Tajikistani Somoni', 'SM', 'TJS', 'TJ', 'Tajikistan', ['Tajikistan'], 2],
  ['TMT', 'Turkmenistani Manat', 'T', 'TMT', 'TM', 'Turkmenistan', ['Turkmenistan'], 2],
  ['TND', 'Tunisian Dinar', 'TND', 'TND', 'TN', 'Tunisia', ['Tunisia'], 3],
  ['TOP', 'Tongan Paanga', 'T$', 'TOP', 'TO', 'Tonga', ['Tonga'], 2],
  ['TTD', 'Trinidad & Tobago Dollar', 'TT$', 'TTD', 'TT', 'Trinidad and Tobago', ['Trinidad and Tobago'], 2],
  ['TWD', 'New Taiwan Dollar', 'NT$', 'TWD', 'TW', 'Taiwan', ['Taiwan'], 2],
  ['TZS', 'Tanzanian Shilling', 'TSh', 'TZS', 'TZ', 'Tanzania', ['Tanzania'], 2],
  ['UAH', 'Ukrainian Hryvnia', '₴', 'UAH', 'UA', 'Ukraine', ['Ukraine'], 2],
  ['UGX', 'Ugandan Shilling', 'USh', 'UGX', 'UG', 'Uganda', ['Uganda'], 0],
  ['UYU', 'Uruguayan Peso', '$U', 'UYU', 'UY', 'Uruguay', ['Uruguay'], 2],
  ['UZS', 'Uzbekistani Som', 'UZS', 'UZS', 'UZ', 'Uzbekistan', ['Uzbekistan'], 2],
  ['VES', 'Venezuelan Bolivar', 'Bs.', 'VES', 'VE', 'Venezuela', ['Venezuela'], 2],
  ['VND', 'Vietnamese Dong', '₫', 'VND', 'VN', 'Vietnam', ['Vietnam'], 0],
  ['VUV', 'Vanuatu Vatu', 'VT', 'VUV', 'VU', 'Vanuatu', ['Vanuatu'], 0],
  ['WST', 'Samoan Tala', 'WS$', 'WST', 'WS', 'Samoa', ['Samoa'], 2],
  ['XAF', 'Central African CFA Franc', 'FCFA', 'XAF', 'CM', 'Central Africa (CEMAC)', ['Cameroon', 'Central African Republic', 'Chad', 'Congo', 'Equatorial Guinea', 'Gabon'], 0],
  ['XCD', 'East Caribbean Dollar', 'EC$', 'XCD', 'AG', 'East Caribbean', ['Antigua and Barbuda', 'Dominica', 'Grenada', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines'], 2],
  ['XOF', 'West African CFA Franc', 'CFA', 'XOF', 'SN', 'West Africa (WAEMU)', ['Benin', 'Burkina Faso', "Cote d'Ivoire", 'Guinea-Bissau', 'Mali', 'Niger', 'Senegal', 'Togo'], 0],
  ['YER', 'Yemeni Rial', 'YER', 'YER', 'YE', 'Yemen', ['Yemen'], 2],
  ['ZAR', 'South African Rand', 'R', 'ZAR', 'ZA', 'South Africa', ['South Africa'], 2],
  ['ZMW', 'Zambian Kwacha', 'ZK', 'ZMW', 'ZM', 'Zambia', ['Zambia'], 2],
  ['ZWL', 'Zimbabwean Dollar', 'Z$', 'ZWL', 'ZW', 'Zimbabwe', ['Zimbabwe'], 2],
];

export const CURRENCIES: CurrencyMeta[] = RAW_CURRENCIES.map(
  ([code, name, symbol, pdfPrefix, flagCountryCode, primaryCountry, countries, decimals = 2, popular = false]) => ({
    code,
    name,
    symbol,
    pdfPrefix,
    flagCountryCode,
    primaryCountry,
    countries,
    decimals,
    popular,
  }),
);

const CURRENCY_BY_CODE = new Map<string, CurrencyMeta>(
  CURRENCIES.map((c) => [c.code.toUpperCase(), c]),
);

export function findCurrencyByCode(code?: string | null): CurrencyMeta | null {
  if (!code) return null;
  return CURRENCY_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function isSupportedCurrencyCode(code?: string | null): boolean {
  return findCurrencyByCode(code) !== null;
}

export interface InvoiceCurrencyDisplayInput {
  showBdt?: boolean | null;
  showAdditionalCurrency?: boolean | null;
  additionalCurrencyCode?: string | null;
  additionalCurrencyAmount?: string | number | null;
}

export interface NormalizedInvoiceCurrencyDisplay {
  showBdt: boolean;
  showAdditionalCurrency: boolean;
  additionalCurrencyCode: string | null;
  additionalCurrencyAmount: number | null;
}

/**
 * Validates and normalizes invoice-level display-only multi-currency settings.
 * - Strictly display-only (never affects BDT accounting).
 * - Prevents both flags from being disabled (falls back to showBdt = true).
 * - Requires a valid ISO 4217 currency code and strictly positive finite amount
 *   whenever showAdditionalCurrency is enabled.
 */
export function validateInvoiceCurrencyDisplay(
  input?: InvoiceCurrencyDisplayInput | null,
): { valid: true; value: NormalizedInvoiceCurrencyDisplay } | { valid: false; error: string } {
  const showAdditionalCurrency = Boolean(input?.showAdditionalCurrency);
  let showBdt = input?.showBdt !== undefined && input?.showBdt !== null ? Boolean(input.showBdt) : true;

  // Never allow an invoice with both display options disabled — retain safe BDT default
  if (!showBdt && !showAdditionalCurrency) {
    showBdt = true;
  }

  const rawCode = (input?.additionalCurrencyCode ?? '').trim().toUpperCase();
  const rawAmtStr =
    input?.additionalCurrencyAmount !== undefined && input?.additionalCurrencyAmount !== null
      ? String(input.additionalCurrencyAmount).trim()
      : '';

  if (showAdditionalCurrency) {
    if (!rawCode) {
      return {
        valid: false,
        error: 'Please select an Additional Currency when "Show Additional Currency Amount" is enabled.',
      };
    }
    const meta = findCurrencyByCode(rawCode);
    if (!meta) {
      return {
        valid: false,
        error: `Unsupported currency code "${rawCode}". Please select a valid ISO 4217 currency.`,
      };
    }
    if (!rawAmtStr) {
      return {
        valid: false,
        error: 'Please enter a valid Additional Currency Amount greater than zero.',
      };
    }
    const parsed = Number(rawAmtStr);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return {
        valid: false,
        error: 'Additional Currency Amount must be a valid positive number.',
      };
    }
    const rounded = Number(parsed.toFixed(Math.min(4, Math.max(2, meta.decimals))));
    return {
      valid: true,
      value: {
        showBdt,
        showAdditionalCurrency: true,
        additionalCurrencyCode: meta.code,
        additionalCurrencyAmount: rounded,
      },
    };
  }

  // Additional currency display is OFF — validate optional values if provided, otherwise keep clean
  let cleanCode: string | null = null;
  let cleanAmount: number | null = null;

  if (rawCode) {
    const meta = findCurrencyByCode(rawCode);
    if (!meta) {
      return {
        valid: false,
        error: `Unsupported currency code "${rawCode}".`,
      };
    }
    cleanCode = meta.code;
  }
  if (rawAmtStr) {
    const parsed = Number(rawAmtStr);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return {
        valid: false,
        error: 'Additional Currency Amount cannot be negative or invalid.',
      };
    }
    cleanAmount = parsed > 0 ? Number(parsed.toFixed(4)) : null;
  }

  return {
    valid: true,
    value: {
      showBdt,
      showAdditionalCurrency: false,
      additionalCurrencyCode: cleanCode,
      additionalCurrencyAmount: cleanAmount,
    },
  };
}

/**
 * Formats an amount with its currency symbol for UI / HTML display.
 * Example: MYR + 22635 -> "RM 22,635" (or "RM 22,635.50" if fractional)
 */
export function formatCurrencyAmountUi(
  amount: number,
  currencyCode: string,
  options?: { forceDecimals?: boolean },
): string {
  const meta = findCurrencyByCode(currencyCode);
  const num = Number(amount) || 0;
  const hasFraction = Math.abs(num - Math.trunc(num)) > 1e-6;
  const maxFrac = meta ? meta.decimals : 2;
  const minFrac = options?.forceDecimals ? maxFrac : hasFraction ? Math.min(2, maxFrac) : 0;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  });
  const sym = meta?.symbol ?? currencyCode.toUpperCase();
  const needsSpace = /^[A-Za-z]/.test(sym) || sym.length > 1;
  return needsSpace ? `${sym} ${formatted}` : `${sym}${formatted}`;
}

/**
 * Formats an amount for jsPDF Helvetica (WinAnsi-safe, zero garbled Unicode symbols).
 * Example: MYR + 22635 -> "RM 22,635.00" (or "BDT 185,000.00", "$1,500.00", "EUR 1,200.00")
 */
export function formatCurrencyAmountPdf(
  amount: number,
  currencyCode: string,
): string {
  const meta = findCurrencyByCode(currencyCode);
  const num = Number(amount) || 0;
  const decimals = meta ? meta.decimals : 2;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const prefix = meta?.pdfPrefix ?? currencyCode.toUpperCase();
  const needsSpace = prefix !== '$';
  return needsSpace ? `${prefix} ${formatted}` : `${prefix}${formatted}`;
}
