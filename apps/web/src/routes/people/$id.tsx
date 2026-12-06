import { createFileRoute } from '@tanstack/react-router';

import { ErrorPage } from '../../error-page.tsx';
import { m } from '../../paraglide/messages.js';
import { loadPerson, usePersonData } from '../../people/data.ts';
import { PersonPage } from '../../people/person-page.tsx';

export const Route = createFileRoute('/people/$id')({
  // The page renders on the server with the person and their neighborhood
  // already fetched, and the browser takes over both from the server.
  loader: async ({ context: { queryClient }, params: { id } }) =>
    loadPerson(queryClient, id),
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
