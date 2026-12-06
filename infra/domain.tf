####################################################################################################
# The front door's certificate
#
# CloudFront only accepts a certificate from us-east-1. DNS for the app's domain is held outside AWS, so the validation record is
# added by hand. This stack does NOT wait for it (no aws_acm_certificate_validation): that would hold an apply for as long as the
# record takes, and the deploy job stops after 15 minutes. Instead the distribution takes the alias and certificate only once
# var.cdn_domain_ready is true; if the certificate is not issued by then CloudFront refuses the update and nothing else changes.
#
# Steps: apply, add the cdn_validation_cname record at the DNS provider, wait for the certificate to be issued, set the
# repository variable CDN_DOMAIN_READY to "true", deploy again. The record stays in DNS for good: ACM renews through it.
####################################################################################################

# Tagged with the app name: the deploy role may only create and change certificates carrying this tag (see infra/initialSetup).
resource "aws_acm_certificate" "cdn" {
  count             = var.app_domain != "" ? 1 : 0
  provider          = aws.us_east_1
  domain_name       = var.app_domain
  validation_method = "DNS"

  tags = {
    Environment = var.environment
    ManagedBy   = "OpenTofu"
    Application = var.app_name
  }

  lifecycle {
    create_before_destroy = true
  }
}

output "cdn_validation_cname" {
  description = "The DNS record that proves you own app_domain, for the front door's certificate. Empty when app_domain is not set."
  value = var.app_domain != "" ? {
    for dvo in aws_acm_certificate.cdn[0].domain_validation_options :
    dvo.domain_name => {
      name  = dvo.resource_record_name
      value = dvo.resource_record_value
    }
  } : {}
}

output "cdn_cname_target" {
  description = "Where app_domain should point once the site has been checked at distribution_domain: a CNAME to this."
  value       = aws_cloudfront_distribution.site.domain_name
}
