// CloudFront viewer-request function for the default (S3) behaviour. S3 holds files, not routes, so a client-side route such as
// /transactions or /plan/projects/abc must be answered with the app's index.html. A path whose last segment has an extension is
// a file: it is left alone, so a missing one is a real 404 from S3. Same rule as src/static/handler.ts; the test is
// src/infra/__tests__/appShellFunction.test.ts. Keep this free of anything that is not in the CloudFront Functions runtime.
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  if (uri.charAt(uri.length - 1) === '/') {
    request.uri = '/index.html';
    return request;
  }

  var last = uri.substring(uri.lastIndexOf('/') + 1);
  // An extension is a dot that is not the first character, as in Node's path.extname: ".hidden" has none, "x." has one.
  if (last.lastIndexOf('.') > 0) {
    return request;
  }

  request.uri = '/index.html';
  return request;
}
