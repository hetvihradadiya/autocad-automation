import { readEnv } from '../backend/dist/config/env.js';
import { ApsService } from '../backend/dist/services/aps.js';
import { CadAutomation } from '../backend/dist/services/cad/automation.js';
import { CadStore } from '../backend/dist/services/cad/store.js';
const env = readEnv();
if (env.CAD_MODE !== 'live')
  throw new Error('Set CAD_MODE=live to run APS setup. This script never submits a WorkItem.');
const result = await new CadAutomation(env, new ApsService(env), new CadStore()).setup();
console.log(JSON.stringify(result, null, 2));
