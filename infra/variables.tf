variable "aws_region" {
  description = "The AWS region to deploy resources in."
  type        = string
  default     = "eu-west-2"
}

variable "state_bucket" {
  description = "The name of the S3 bucket to store Terraform state."
  type        = string
}

variable "app_domain" {
  type        = string
  description = "Custom hostname for the app, such as hearth.example.com. Leave empty to use the API Gateway URL (the api_endpoint output)."
  default     = ""
}

# False until the DNS record that validates the front door's certificate has been added and the certificate is issued. While it is
# false the distribution has no alias and uses CloudFront's own certificate, so it can be checked at its *.cloudfront.net address.
# Set from the repository variable CDN_DOMAIN_READY. Needs app_domain.
variable "cdn_domain_ready" {
  type        = bool
  description = "Put app_domain and its certificate on the CloudFront distribution. Only after the certificate is validated."
  default     = false
}

variable "app_name" {
  # No default (matches state_bucket): this names/tags every resource in the
  # stack. A generic placeholder default here would let a local `tofu plan`/`apply`
  # run without TF_VAR_app_name silently target the wrong name and plan to rename
  # and replace the whole stack (Lambda functions, DynamoDB table, IAM roles).
  description = "The name of the application. Every resource name starts with it, and so does the deploy role's permission scope."
  type        = string
}

variable "environment" {
  type    = string
  default = "production"
}

variable "auth0_domain" {
  type        = string
  description = "Auth0 domain"
  sensitive   = true
}

variable "auth0_client_id" {
  type        = string
  description = "Auth0 client ID"
  sensitive   = true
}

variable "auth0_audience" {
  type        = string
  description = "Auth0 API audience identifier"
  sensitive   = true
}

# The public half of the VAPID key pair. Safe to expose in the browser; the private half lives only in SSM Parameter Store.
# Empty until the key pair is created (step 6).
variable "vapid_public_key" {
  type        = string
  description = "VAPID public key for web push. Leave empty until push is set up."
  default     = ""
}

# Who the push services can contact about this sender, as they require.
variable "vapid_subject" {
  type        = string
  description = "VAPID subject: an https or mailto address that identifies this app. Leave empty until push is set up."
  default     = ""
}

# Where sign-up and security alerts are emailed. Empty means the topic exists but has no subscriber.
variable "alert_email" {
  type        = string
  description = "Email address for sign-up and security alerts. Leave empty to create the topic without a subscription."
  default     = ""
}
