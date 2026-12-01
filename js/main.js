import { loadJson } from './data.js';
import { initNouns } from './modules/nouns.js';
import { initVerbs } from './modules/verbs.js';
import { initNavigation } from './modules/navigation.js';
import { initCountries } from './modules/countries.js';
import { initNumbers } from './modules/numbers.js';
import { initNotes } from './modules/notes.js';

// 入口只負責啟動各個獨立模組。
initNouns(loadJson);
initVerbs(loadJson);
initNavigation();
initCountries(loadJson);
initNumbers(loadJson);
initNotes(loadJson);
