import type { Router } from '../api/router';
import { registerCalendarRoutes } from '../api/calendar';
import { registerHouseholdRoutes } from '../api/households';
import { registerItemRoutes } from '../api/items';
import { registerMealRoutes } from '../api/meals';
import { registerMoneyRoutes } from '../api/money';
import { registerProjectRoutes } from '../api/projects';
import { registerCoreRoutes } from '../api/routes';
import { registerTaskRoutes } from '../api/tasks';

// The route groups the demo serves. Push is left out: it needs the push service. Feed writes are registered with the calendar but
// the fetch takeover answers them first, because feeds need the network and a key.
export function registerDemoRoutes(router: Router): void {
  registerCoreRoutes(router);
  registerHouseholdRoutes(router);
  registerTaskRoutes(router);
  registerItemRoutes(router);
  registerMealRoutes(router);
  registerMoneyRoutes(router);
  registerCalendarRoutes(router);
  registerProjectRoutes(router);
}
