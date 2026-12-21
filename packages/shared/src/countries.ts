export interface CountryMeta {
  code: string;
  name: string;
  nationality: string;
  dialCode: string;
  flag: string;
  minDigits: number;
  maxDigits: number;
  placeholder: string;
}

type RawCountryTuple = [
  code: string,
  name: string,
  nationality: string,
  dialCode: string,
  minDigits?: number,
  maxDigits?: number,
  placeholder?: string,
];

function codeToFlag(code: string): string {
  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

const RAW_COUNTRIES: RawCountryTuple[] = [
  ['BD', 'Bangladesh', 'Bangladeshi', '+880', 10, 10, '1711-234567'],
  ['AF', 'Afghanistan', 'Afghan', '+93', 9, 9, '70-123-4567'],
  ['AL', 'Albania', 'Albanian', '+355', 9, 9, '67-212-3456'],
  ['DZ', 'Algeria', 'Algerian', '+213', 9, 9, '551-23-45-67'],
  ['AD', 'Andorra', 'Andorran', '+376', 6, 9, '312-345'],
  ['AO', 'Angola', 'Angolan', '+244', 9, 9, '923-123-456'],
  ['AG', 'Antigua and Barbuda', 'Antiguan', '+1268', 7, 7, '464-1234'],
  ['AR', 'Argentina', 'Argentine', '+54', 10, 10, '911-2345-6789'],
  ['AM', 'Armenia', 'Armenian', '+374', 8, 8, '77-123456'],
  ['AU', 'Australia', 'Australian', '+61', 9, 9, '412-345-678'],
  ['AT', 'Austria', 'Austrian', '+43', 10, 11, '664-1234567'],
  ['AZ', 'Azerbaijan', 'Azerbaijani', '+994', 9, 9, '50-123-45-67'],
  ['BS', 'Bahamas', 'Bahamian', '+1242', 7, 7, '359-1234'],
  ['BH', 'Bahrain', 'Bahraini', '+973', 8, 8, '3612-3456'],
  ['BB', 'Barbados', 'Barbadian', '+1246', 7, 7, '250-1234'],
  ['BY', 'Belarus', 'Belarusian', '+375', 9, 9, '29-491-1911'],
  ['BE', 'Belgium', 'Belgian', '+32', 9, 9, '470-12-34-56'],
  ['BZ', 'Belize', 'Belizean', '+501', 7, 7, '622-1234'],
  ['BJ', 'Benin', 'Beninese', '+229', 8, 8, '90-01-12-34'],
  ['BT', 'Bhutan', 'Bhutanese', '+975', 8, 8, '17-12-34-56'],
  ['BO', 'Bolivia', 'Bolivian', '+591', 8, 8, '712-34567'],
  ['BA', 'Bosnia and Herzegovina', 'Bosnian', '+387', 8, 9, '61-123-456'],
  ['BW', 'Botswana', 'Motswana', '+267', 8, 8, '71-123-456'],
  ['BR', 'Brazil', 'Brazilian', '+55', 10, 11, '11-96123-4567'],
  ['BN', 'Brunei', 'Bruneian', '+673', 7, 7, '712-3456'],
  ['BG', 'Bulgaria', 'Bulgarian', '+359', 8, 9, '48-123-456'],
  ['BF', 'Burkina Faso', 'Burkinabe', '+226', 8, 8, '70-12-34-56'],
  ['BI', 'Burundi', 'Burundian', '+257', 8, 8, '79-561-234'],
  ['CV', 'Cabo Verde', 'Cape Verdean', '+238', 7, 7, '991-12-34'],
  ['KH', 'Cambodia', 'Cambodian', '+855', 8, 9, '91-234-567'],
  ['CM', 'Cameroon', 'Cameroonian', '+237', 9, 9, '6-71-23-45-67'],
  ['CA', 'Canada', 'Canadian', '+1', 10, 10, '416-555-0198'],
  ['CF', 'Central African Republic', 'Central African', '+236', 8, 8, '70-01-23-45'],
  ['TD', 'Chad', 'Chadian', '+235', 8, 8, '63-01-23-45'],
  ['CL', 'Chile', 'Chilean', '+56', 9, 9, '9-6123-4567'],
  ['CN', 'China', 'Chinese', '+86', 11, 11, '138-0013-8000'],
  ['CO', 'Colombia', 'Colombian', '+57', 10, 10, '321-123-4567'],
  ['KM', 'Comoros', 'Comorian', '+269', 7, 7, '321-23-45'],
  ['CG', 'Congo', 'Congolese', '+242', 9, 9, '06-123-4567'],
  ['CD', 'Congo (DRC)', 'Congolese', '+243', 9, 9, '991-234-567'],
  ['CR', 'Costa Rica', 'Costa Rican', '+506', 8, 8, '8312-3456'],
  ['CI', "Cote d'Ivoire", 'Ivorian', '+225', 10, 10, '01-23-45-67-89'],
  ['HR', 'Croatia', 'Croatian', '+385', 9, 9, '91-234-5678'],
  ['CU', 'Cuba', 'Cuban', '+53', 8, 8, '5-123-4567'],
  ['CY', 'Cyprus', 'Cypriot', '+357', 8, 8, '96-123456'],
  ['CZ', 'Czechia', 'Czech', '+420', 9, 9, '601-123-456'],
  ['DK', 'Denmark', 'Danish', '+45', 8, 8, '32-12-34-56'],
  ['DJ', 'Djibouti', 'Djiboutian', '+253', 8, 8, '77-83-10-01'],
  ['DM', 'Dominica', 'Dominican', '+1767', 7, 7, '225-1234'],
  ['DO', 'Dominican Republic', 'Dominican', '+1809', 7, 7, '234-5678'],
  ['EC', 'Ecuador', 'Ecuadorian', '+593', 9, 9, '99-123-4567'],
  ['EG', 'Egypt', 'Egyptian', '+20', 10, 10, '100-123-4567'],
  ['SV', 'El Salvador', 'Salvadoran', '+503', 8, 8, '7012-3456'],
  ['GQ', 'Equatorial Guinea', 'Equatorial Guinean', '+240', 9, 9, '222-123-456'],
  ['ER', 'Eritrea', 'Eritrean', '+291', 7, 7, '7-123-456'],
  ['EE', 'Estonia', 'Estonian', '+372', 7, 8, '5123-4567'],
  ['SZ', 'Eswatini', 'Swazi', '+268', 8, 8, '7612-3456'],
  ['ET', 'Ethiopia', 'Ethiopian', '+251', 9, 9, '91-123-4567'],
  ['FJ', 'Fiji', 'Fijian', '+679', 7, 7, '701-2345'],
  ['FI', 'Finland', 'Finnish', '+358', 9, 10, '41-234-5678'],
  ['FR', 'France', 'French', '+33', 9, 9, '6-12-34-56-78'],
  ['GA', 'Gabon', 'Gabonese', '+241', 7, 8, '06-03-12-34'],
  ['GM', 'Gambia', 'Gambian', '+220', 7, 7, '301-2345'],
  ['GE', 'Georgia', 'Georgian', '+995', 9, 9, '555-12-34-56'],
  ['DE', 'Germany', 'German', '+49', 10, 11, '151-23456789'],
  ['GH', 'Ghana', 'Ghanaian', '+233', 9, 9, '23-123-4567'],
  ['GR', 'Greece', 'Greek', '+30', 10, 10, '691-234-5678'],
  ['GD', 'Grenada', 'Grenadian', '+1473', 7, 7, '403-1234'],
  ['GT', 'Guatemala', 'Guatemalan', '+502', 8, 8, '5123-4567'],
  ['GN', 'Guinea', 'Guinean', '+224', 9, 9, '601-12-34-56'],
  ['GW', 'Guinea-Bissau', 'Bissau-Guinean', '+245', 7, 9, '955-012-345'],
  ['GY', 'Guyana', 'Guyanese', '+592', 7, 7, '609-1234'],
  ['HT', 'Haiti', 'Haitian', '+509', 8, 8, '34-10-1234'],
  ['HN', 'Honduras', 'Honduran', '+504', 8, 8, '9123-4567'],
  ['HK', 'Hong Kong', 'Hong Konger', '+852', 8, 8, '5123-4567'],
  ['HU', 'Hungary', 'Hungarian', '+36', 9, 9, '20-123-4567'],
  ['IS', 'Iceland', 'Icelandic', '+354', 7, 7, '611-1234'],
  ['IN', 'India', 'Indian', '+91', 10, 10, '98765-43210'],
  ['ID', 'Indonesia', 'Indonesian', '+62', 9, 12, '812-3456-7890'],
  ['IR', 'Iran', 'Iranian', '+98', 10, 10, '912-345-6789'],
  ['IQ', 'Iraq', 'Iraqi', '+964', 10, 10, '791-234-5678'],
  ['IE', 'Ireland', 'Irish', '+353', 9, 9, '85-012-3456'],
  ['IL', 'Israel', 'Israeli', '+972', 9, 9, '50-234-5678'],
  ['IT', 'Italy', 'Italian', '+39', 9, 10, '312-345-6789'],
  ['JM', 'Jamaica', 'Jamaican', '+1876', 7, 7, '210-1234'],
  ['JP', 'Japan', 'Japanese', '+81', 10, 10, '90-1234-5678'],
  ['JO', 'Jordan', 'Jordanian', '+962', 9, 9, '7-9012-3456'],
  ['KZ', 'Kazakhstan', 'Kazakh', '+7', 10, 10, '771-000-9998'],
  ['KE', 'Kenya', 'Kenyan', '+254', 9, 9, '712-123456'],
  ['KI', 'Kiribati', 'I-Kiribati', '+686', 5, 8, '7200-1234'],
  ['KP', 'North Korea', 'North Korean', '+850', 8, 10, '192-123-4567'],
  ['KR', 'South Korea', 'South Korean', '+82', 9, 10, '10-1234-5678'],
  ['KW', 'Kuwait', 'Kuwaiti', '+965', 8, 8, '5012-3456'],
  ['KG', 'Kyrgyzstan', 'Kyrgyz', '+996', 9, 9, '700-123-456'],
  ['LA', 'Laos', 'Lao', '+856', 9, 10, '20-23-123-456'],
  ['LV', 'Latvia', 'Latvian', '+371', 8, 8, '21-234-567'],
  ['LB', 'Lebanon', 'Lebanese', '+961', 7, 8, '71-123-456'],
  ['LS', 'Lesotho', 'Mosotho', '+266', 8, 8, '5012-3456'],
  ['LR', 'Liberia', 'Liberian', '+231', 7, 9, '77-012-3456'],
  ['LY', 'Libya', 'Libyan', '+218', 9, 9, '91-234-5678'],
  ['LI', 'Liechtenstein', 'Liechtensteiner', '+423', 7, 9, '660-234-567'],
  ['LT', 'Lithuania', 'Lithuanian', '+370', 8, 8, '612-34567'],
  ['LU', 'Luxembourg', 'Luxembourger', '+352', 6, 9, '628-123-456'],
  ['MO', 'Macau', 'Macanese', '+853', 8, 8, '6612-3456'],
  ['MG', 'Madagascar', 'Malagasy', '+261', 9, 9, '32-12-345-67'],
  ['MW', 'Malawi', 'Malawian', '+265', 9, 9, '991-23-45-67'],
  ['MY', 'Malaysia', 'Malaysian', '+60', 9, 10, '12-345-6789'],
  ['MV', 'Maldives', 'Maldivian', '+960', 7, 7, '771-2345'],
  ['ML', 'Mali', 'Malian', '+223', 8, 8, '65-01-23-45'],
  ['MT', 'Malta', 'Maltese', '+356', 8, 8, '9696-1234'],
  ['MH', 'Marshall Islands', 'Marshallese', '+692', 7, 7, '235-1234'],
  ['MR', 'Mauritania', 'Mauritanian', '+222', 8, 8, '22-12-34-56'],
  ['MU', 'Mauritius', 'Mauritian', '+230', 8, 8, '5251-2345'],
  ['MX', 'Mexico', 'Mexican', '+52', 10, 10, '222-123-4567'],
  ['FM', 'Micronesia', 'Micronesian', '+691', 7, 7, '350-1234'],
  ['MD', 'Moldova', 'Moldovan', '+373', 8, 8, '621-12-345'],
  ['MC', 'Monaco', 'Monacan', '+377', 8, 9, '6-12-34-56-78'],
  ['MN', 'Mongolia', 'Mongolian', '+976', 8, 8, '8812-3456'],
  ['ME', 'Montenegro', 'Montenegrin', '+382', 8, 8, '67-622-901'],
  ['MA', 'Morocco', 'Moroccan', '+212', 9, 9, '650-123456'],
  ['MZ', 'Mozambique', 'Mozambican', '+258', 9, 9, '82-123-4567'],
  ['MM', 'Myanmar', 'Burmese', '+95', 8, 10, '9-212-3456'],
  ['NA', 'Namibia', 'Namibian', '+264', 9, 9, '81-123-4567'],
  ['NR', 'Nauru', 'Nauruan', '+674', 7, 7, '555-1234'],
  ['NP', 'Nepal', 'Nepalese', '+977', 10, 10, '984-1234567'],
  ['NL', 'Netherlands', 'Dutch', '+31', 9, 9, '6-12345678'],
  ['NZ', 'New Zealand', 'New Zealander', '+64', 8, 10, '21-123-4567'],
  ['NI', 'Nicaragua', 'Nicaraguan', '+505', 8, 8, '8123-4567'],
  ['NE', 'Niger', 'Nigerien', '+227', 8, 8, '93-12-34-56'],
  ['NG', 'Nigeria', 'Nigerian', '+234', 10, 10, '802-123-4567'],
  ['MK', 'North Macedonia', 'Macedonian', '+389', 8, 8, '72-345-678'],
  ['NO', 'Norway', 'Norwegian', '+47', 8, 8, '406-12-345'],
  ['OM', 'Oman', 'Omani', '+968', 8, 8, '9212-3456'],
  ['PK', 'Pakistan', 'Pakistani', '+92', 10, 10, '300-1234567'],
  ['PW', 'Palau', 'Palauan', '+680', 7, 7, '620-1234'],
  ['PS', 'Palestine', 'Palestinian', '+970', 9, 9, '599-123-456'],
  ['PA', 'Panama', 'Panamanian', '+507', 8, 8, '6123-4567'],
  ['PG', 'Papua New Guinea', 'Papua New Guinean', '+675', 8, 8, '7012-3456'],
  ['PY', 'Paraguay', 'Paraguayan', '+595', 9, 9, '961-456789'],
  ['PE', 'Peru', 'Peruvian', '+51', 9, 9, '912-345-678'],
  ['PH', 'Philippines', 'Filipino', '+63', 10, 10, '905-123-4567'],
  ['PL', 'Poland', 'Polish', '+48', 9, 9, '512-345-678'],
  ['PT', 'Portugal', 'Portuguese', '+351', 9, 9, '912-345-678'],
  ['QA', 'Qatar', 'Qatari', '+974', 8, 8, '3312-3456'],
  ['RO', 'Romania', 'Romanian', '+40', 9, 9, '712-034-567'],
  ['RU', 'Russia', 'Russian', '+7', 10, 10, '912-345-67-89'],
  ['RW', 'Rwanda', 'Rwandan', '+250', 9, 9, '720-123-456'],
  ['KN', 'Saint Kitts and Nevis', 'Kittitian', '+1869', 7, 7, '765-2917'],
  ['LC', 'Saint Lucia', 'Saint Lucian', '+1758', 7, 7, '284-5678'],
  ['VC', 'Saint Vincent and the Grenadines', 'Vincentian', '+1784', 7, 7, '430-1234'],
  ['WS', 'Samoa', 'Samoan', '+685', 7, 7, '72-12345'],
  ['SM', 'San Marino', 'Sammarinese', '+378', 8, 10, '66-66-12-12'],
  ['ST', 'Sao Tome and Principe', 'Sao Tomean', '+239', 7, 7, '981-2345'],
  ['SA', 'Saudi Arabia', 'Saudi Arabian', '+966', 9, 9, '50-123-4567'],
  ['SN', 'Senegal', 'Senegalese', '+221', 9, 9, '70-123-45-67'],
  ['RS', 'Serbia', 'Serbian', '+381', 8, 9, '60-1234567'],
  ['SC', 'Seychelles', 'Seychellois', '+248', 7, 7, '2-510-123'],
  ['SL', 'Sierra Leone', 'Sierra Leonean', '+232', 8, 8, '25-123456'],
  ['SG', 'Singapore', 'Singaporean', '+65', 8, 8, '8123-4567'],
  ['SK', 'Slovakia', 'Slovak', '+421', 9, 9, '912-123-456'],
  ['SI', 'Slovenia', 'Slovenian', '+386', 8, 8, '31-234-567'],
  ['SB', 'Solomon Islands', 'Solomon Islander', '+677', 7, 7, '742-1234'],
  ['SO', 'Somalia', 'Somali', '+252', 8, 9, '7-1123456'],
  ['ZA', 'South Africa', 'South African', '+27', 9, 9, '71-123-4567'],
  ['SS', 'South Sudan', 'South Sudanese', '+211', 9, 9, '977-123-456'],
  ['ES', 'Spain', 'Spanish', '+34', 9, 9, '612-34-56-78'],
  ['LK', 'Sri Lanka', 'Sri Lankan', '+94', 9, 9, '71-234-5678'],
  ['SD', 'Sudan', 'Sudanese', '+249', 9, 9, '91-123-1234'],
  ['SR', 'Suriname', 'Surinamese', '+597', 7, 7, '741-2345'],
  ['SE', 'Sweden', 'Swedish', '+46', 9, 9, '70-123-45-67'],
  ['CH', 'Switzerland', 'Swiss', '+41', 9, 9, '78-123-45-67'],
  ['SY', 'Syria', 'Syrian', '+963', 9, 9, '944-567-890'],
  ['TW', 'Taiwan', 'Taiwanese', '+886', 9, 9, '912-345-678'],
  ['TJ', 'Tajikistan', 'Tajik', '+992', 9, 9, '917-12-3456'],
  ['TZ', 'Tanzania', 'Tanzanian', '+255', 9, 9, '621-234-567'],
  ['TH', 'Thailand', 'Thai', '+66', 9, 9, '81-234-5678'],
  ['TL', 'Timor-Leste', 'Timorese', '+670', 8, 8, '7721-2345'],
  ['TG', 'Togo', 'Togolese', '+228', 8, 8, '90-11-23-45'],
  ['TO', 'Tonga', 'Tongan', '+676', 5, 7, '771-5123'],
  ['TT', 'Trinidad and Tobago', 'Trinidadian', '+1868', 7, 7, '291-1234'],
  ['TN', 'Tunisia', 'Tunisian', '+216', 8, 8, '20-123-456'],
  ['TR', 'Turkey', 'Turkish', '+90', 10, 10, '532-123-4567'],
  ['TM', 'Turkmenistan', 'Turkmen', '+993', 8, 8, '66-123456'],
  ['TV', 'Tuvalu', 'Tuvaluan', '+688', 5, 6, '901234'],
  ['UG', 'Uganda', 'Ugandan', '+256', 9, 9, '712-345678'],
  ['UA', 'Ukraine', 'Ukrainian', '+380', 9, 9, '50-123-4567'],
  ['AE', 'United Arab Emirates', 'Emirati', '+971', 9, 9, '50-123-4567'],
  ['GB', 'United Kingdom', 'British', '+44', 10, 10, '7700-900123'],
  ['US', 'United States', 'American', '+1', 10, 10, '202-555-0147'],
  ['UY', 'Uruguay', 'Uruguayan', '+598', 8, 8, '94-231-234'],
  ['UZ', 'Uzbekistan', 'Uzbek', '+998', 9, 9, '91-234-56-78'],
  ['VU', 'Vanuatu', 'Ni-Vanuatu', '+678', 7, 7, '591-2345'],
  ['VA', 'Vatican City', 'Vatican', '+379', 6, 10, '06-6982-1234'],
  ['VE', 'Venezuela', 'Venezuelan', '+58', 10, 10, '412-1234567'],
  ['VN', 'Vietnam', 'Vietnamese', '+84', 9, 10, '91-234-56-78'],
  ['YE', 'Yemen', 'Yemeni', '+967', 9, 9, '712-345-678'],
  ['ZM', 'Zambia', 'Zambian', '+260', 9, 9, '95-5123456'],
  ['ZW', 'Zimbabwe', 'Zimbabwean', '+263', 9, 9, '71-234-5678'],
];

export const COUNTRIES: CountryMeta[] = RAW_COUNTRIES.map(
  ([code, name, nationality, dialCode, minDigits = 7, maxDigits = 12, placeholder = '123456789']) => ({
    code,
    name,
    nationality,
    dialCode,
    flag: codeToFlag(code),
    minDigits,
    maxDigits,
    placeholder,
  }),
);

export function findCountryByCode(code?: string): CountryMeta {
  return COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];
}

const COUNTRY_NAME_ALIASES: Record<string, string> = {
  usa: 'US',
  'u.s.a': 'US',
  'u.s.a.': 'US',
  'united states of america': 'US',
  us: 'US',
  uk: 'GB',
  'u.k.': 'GB',
  'great britain': 'GB',
  england: 'GB',
  britain: 'GB',
  uae: 'AE',
  'u.a.e.': 'AE',
  ksa: 'SA',
  'south korea': 'KR',
  'republic of korea': 'KR',
  'viet nam': 'VN',
  'czech republic': 'CZ',
};

/**
 * Resolves a stored branch/client country string (ISO code, full country name, or
 * common alias) to its CountryMeta without falling back to a default country.
 * Returns null when missing or unrecognized.
 */
export function findCountryByNameOrCode(value?: string | null): CountryMeta | null {
  const clean = (value ?? '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const aliasCode = COUNTRY_NAME_ALIASES[lower];
  if (aliasCode) {
    return COUNTRIES.find((c) => c.code === aliasCode) ?? null;
  }
  return (
    COUNTRIES.find(
      (c) => c.code.toLowerCase() === lower || c.name.toLowerCase() === lower,
    ) ?? null
  );
}

export function formatNationalPhone(rawDigits: string, countryCode: string): string {
  let digits = rawDigits.replace(/\D/g, '');
  const country = findCountryByCode(countryCode);
  const dialDigits = country.dialCode.replace(/\D/g, '');
  if (digits.startsWith(dialDigits) && digits.length > country.minDigits) {
    digits = digits.slice(dialDigits.length);
  }
  if (country.code === 'BD' && digits.startsWith('0') && digits.length > 10) {
    digits = digits.slice(1);
  }
  digits = digits.slice(0, country.maxDigits);
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
}

export function validatePhoneForCountry(
  phoneInput: string,
  countryCode: string,
): { valid: boolean; e164: string; error?: string } {
  const country = findCountryByCode(countryCode);
  let digits = phoneInput.replace(/\D/g, '');
  const dialDigits = country.dialCode.replace(/\D/g, '');
  if (digits.startsWith(dialDigits) && digits.length > country.minDigits) {
    digits = digits.slice(dialDigits.length);
  }
  if (country.code === 'BD' && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length < country.minDigits || digits.length > country.maxDigits) {
    const expected =
      country.minDigits === country.maxDigits
        ? `${country.minDigits} digits`
        : `${country.minDigits}-${country.maxDigits} digits`;
    return {
      valid: false,
      e164: `${country.dialCode}${digits}`,
      error: `${country.name} (${country.dialCode}) mobile number must be ${expected}.`,
    };
  }
  return {
    valid: true,
    e164: `${country.dialCode}${digits}`,
  };
}
