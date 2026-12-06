####################################################################################################
# The front door: one CloudFront distribution in front of a private S3 bucket and the API
#
# The app's files (index.html, assets, the service worker, config.json) are served from S3, so no request for a file runs a Lambda
# or counts against the account's Lambda concurrency. /api/* goes on to API Gateway, so the browser still sees one hostname and
# needs no CORS. Design: docs/designs/cloudfront-frontdoor.md.
#
# Nothing here is reachable until DNS points at it. Until var.cdn_domain_ready is true the distribution has no alias and uses
# CloudFront's own certificate, so it can be checked at its *.cloudfront.net address first.
####################################################################################################

locals {
  # AWS managed policies, by their fixed IDs (their names are not looked up, so the deploy role needs no extra read permission).
  # CachingDisabled and AllViewerExceptHostHeader: everything is forwarded to API Gateway except Host, which API Gateway rejects
  # when it is not its own.
  caching_disabled_policy_id       = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
  all_viewer_except_host_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac"
  site_origin_id                   = "site"
  api_origin_id                    = "api"
  # Written by the build (scripts/build-static-handler.cjs) from the built index.html, so the inline-script hashes are the ones
  # the container uses too. The fallback only lets `tofu validate` run without a build; the headers policy refuses it at plan time.
  csp = try(trimspace(file("${path.module}/../build/csp-report-only.txt")), "")
}

####################################################################################################
# The bucket. Private: only this distribution can read it.
####################################################################################################

resource "aws_s3_bucket" "site" {
  # Bucket names are global, so the account id keeps this one from clashing with someone else's. The deploy role may only touch
  # buckets named "<app_name>-site-*".
  bucket = "${var.app_name}-site-${data.aws_caller_identity.current.account_id}"

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }
}

resource "aws_s3_bucket_public_access_block" "site" {
  bucket                  = aws_s3_bucket.site.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# A deploy writes every file again (scripts/deploy-site.mjs), so a file a current build still uses is never older than its last
# deploy. A file from a build nobody has deployed for 30 days is removed. Open tabs and installed service workers keep asking for
# their old hashed files until then.
resource "aws_s3_bucket_lifecycle_configuration" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    id     = "expire-old-files"
    status = "Enabled"

    filter {}

    expiration {
      days = 30
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

# Read for this distribution only. s3:ListBucket is what makes S3 answer a missing key with 404: without it S3 hides a missing key
# behind 403, and the only way to turn that into a 404 is a custom error response, which would also rewrite the API's errors.
data "aws_iam_policy_document" "site_bucket" {
  statement {
    sid       = "ReadFilesFromThisDistribution"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }

  statement {
    sid       = "ListForARealNotFound"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.site.arn]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = data.aws_iam_policy_document.site_bucket.json

  # The policy is only safe with the public access block in place, so it is never applied before it.
  depends_on = [aws_s3_bucket_public_access_block.site]
}

####################################################################################################
# How CloudFront reads the bucket, and what it adds to every file it serves
####################################################################################################

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = "${var.app_name}-site"
  description                       = "Lets the ${var.app_name} distribution read its bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Each file's own Cache-Control decides how long it is kept (scripts/deploy-site.mjs sets it): hashed assets for a year, index.html
# and the service worker not at all. The managed CachingOptimized policy has a one second minimum, which would override no-cache.
resource "aws_cloudfront_cache_policy" "site" {
  name        = "${var.app_name}-site"
  comment     = "Honour the Cache-Control set on each file"
  min_ttl     = 0
  default_ttl = 0
  max_ttl     = 31536000

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip   = true
    enable_accept_encoding_brotli = true

    cookies_config {
      cookie_behavior = "none"
    }
    headers_config {
      header_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# The four headers the static Lambda sent, and its Content-Security-Policy in report-only mode. One change from the Lambda: the
# policy is on every file, not only the page. In report-only mode it blocks nothing.
resource "aws_cloudfront_response_headers_policy" "site" {
  name    = "${var.app_name}-site"
  comment = "Security headers and the report-only content security policy"

  security_headers_config {
    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "DENY"
      override     = true
    }

    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
  }

  custom_headers_config {
    items {
      header   = "Content-Security-Policy-Report-Only"
      value    = local.csp
      override = true
    }
  }

  lifecycle {
    precondition {
      condition     = local.csp != ""
      error_message = "build/csp-report-only.txt is missing or empty. Run `yarn build` before planning: it writes the content security policy this header carries."
    }
  }
}

# Answers a client-side route (/transactions, /join) with index.html. Only on the bucket behaviour: /api/* must never be rewritten.
resource "aws_cloudfront_function" "app_shell" {
  name    = "${var.app_name}-app-shell"
  runtime = "cloudfront-js-2.0"
  comment = "Answer a route with index.html; leave a file path alone so a missing file is a 404"
  publish = true
  code    = file("${path.module}/cdn/app-shell.js")
}

####################################################################################################
# The distribution
####################################################################################################

resource "aws_cloudfront_distribution" "site" {
  enabled         = true
  is_ipv6_enabled = true
  http_version    = "http2and3"
  comment         = "${var.app_name} front door"
  price_class     = "PriceClass_100"

  aliases = var.cdn_domain_ready ? [var.app_domain] : []

  origin {
    origin_id                = local.site_origin_id
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  # API Gateway's own address, without its scheme. The stage is $default, so there is no origin path.
  origin {
    origin_id   = local.api_origin_id
    domain_name = trimprefix(aws_apigatewayv2_api.app.api_endpoint, "https://")

    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = "https-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 30
      origin_keepalive_timeout = 5
    }
  }

  # Every method, nothing cached, nothing rewritten. No custom_error_response anywhere on this distribution: it would turn a real
  # API 403 or 404 into the app's index.html. PATCH is the method task updates use.
  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = local.api_origin_id
    allowed_methods          = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods           = ["GET", "HEAD"]
    viewer_protocol_policy   = "redirect-to-https"
    cache_policy_id          = local.caching_disabled_policy_id
    origin_request_policy_id = local.all_viewer_except_host_policy_id
    compress                 = true
  }

  default_cache_behavior {
    target_origin_id           = local.site_origin_id
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    viewer_protocol_policy     = "redirect-to-https"
    cache_policy_id            = aws_cloudfront_cache_policy.site.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
    compress                   = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.app_shell.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = var.cdn_domain_ready ? null : true
    acm_certificate_arn            = var.cdn_domain_ready ? aws_acm_certificate.cdn[0].arn : null
    ssl_support_method             = var.cdn_domain_ready ? "sni-only" : null
    minimum_protocol_version       = var.cdn_domain_ready ? "TLSv1.2_2021" : "TLSv1"
  }

  # Tagged: the deploy role may only change a distribution that carries the app's tag (infra/initialSetup).
  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }

  lifecycle {
    precondition {
      condition     = !var.cdn_domain_ready || var.app_domain != ""
      error_message = "cdn_domain_ready is true but app_domain is empty: there is no hostname to put on the distribution."
    }
  }
}

####################################################################################################
# What the deploy script (scripts/deploy-site.mjs) reads
####################################################################################################

output "site_bucket" {
  description = "The bucket the app's files are uploaded to."
  value       = aws_s3_bucket.site.bucket
}

output "distribution_id" {
  description = "The distribution to clear after an upload."
  value       = aws_cloudfront_distribution.site.id
}

output "distribution_domain" {
  description = "The distribution's own address. The site is reachable here before DNS points at it, and the post-deploy checks use it."
  value       = aws_cloudfront_distribution.site.domain_name
}
