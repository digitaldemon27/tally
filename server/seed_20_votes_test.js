// Never modify existing application records. The fixture creates its own database.
import { runFixture } from './services/voteFixture.js';
await runFixture(20);
