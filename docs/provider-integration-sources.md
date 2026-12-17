# Provider integration sources

Official documentation reviewed for the external adapter implementation:

- Square Sandbox overview: https://developer.squareup.com/docs/devtools/sandbox/overview
- Square Webhooks overview: https://developer.squareup.com/docs/webhooks/overview
- Square OAuth overview: https://developer.squareup.com/docs/oauth-api/overview
- Clover OAuth: https://docs.clover.com/dev/docs/use-oauth
- Clover OAuth flows: https://docs.clover.com/dev/docs/oauth-flows-in-clover
- Clover REST API calls: https://docs.clover.com/dev/docs/making-rest-api-calls
- Clover general FAQs/webhooks: https://docs.clover.com/dev/docs/general-faqs
- Clover sandbox test token: https://docs.clover.com/dev/docs/generate-a-test-api-token
- Toast integration process: https://doc.toasttab.com/doc/devguide/integrationDevProcess.html
- Toast standard API access: https://doc.toasttab.com/doc/devguide/devApiAccessUserGuide.html
- Toast partners webhook: https://doc.toasttab.com/doc/devguide/apiPartnersWebhook.html
- Toast accessible restaurants: https://doc.toasttab.com/doc/devguide/apiPartnersGettingAccessibleRestaurants.html
- Toast API overview: https://doc.toasttab.com/doc/devguide/apiOverview.html

Key constraints confirmed: Square and Clover use merchant authorization/token flows and webhook subscriptions; Square provides an isolated sandbox; Toast partner API credentials and restaurant access are provided through the Toast integration partnership process, with the partners webhook as the primary connection lifecycle signal.
