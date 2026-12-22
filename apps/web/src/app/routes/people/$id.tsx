import { createFileRoute } from '@tanstack/react-router';

import { ErrorPage } from '../../../components/error-page.tsx';
import {
  loadPerson,
  usePersonData,
} from '../../../features/people/api/load-person.ts';
import { PersonPage } from '../../../features/people/components/person-page.tsx';
import { m } from '../../../lib/paraglide/messages.js';

export const Route = createFileRoute('/people/$id')({
  // The page renders on the server with the person and their neighborhood
  // already fetched, and the browser takes over both from the server.
  loader: async ({ context: { queryClient }, params: { id } }) =>
    await loadPerson(queryClient, id),
  head: ({ loaderData }) => ({
    meta:
      loaderData === undefined
        ? []
        : [{ title: m.personPageTitle({ name: loaderData.name }) }],
  }),
  component: PersonRoute,
  errorComponent: ErrorPage,
});

function PersonRoute() {
  const { id } = Route.useParams();
  return <PersonPage {...usePersonData(id)} />;
}
