import { runWorker, type TableRoom } from '@perabel-hub/game-core';
import { execute } from './yacht/yacht.js';

await runWorker<TableRoom>('yacht', execute);
