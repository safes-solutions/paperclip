# AgentCore audit delivery

Provision a separate private SSE-S3 bucket in the same AWS account and region.
Use `--audit-bucket <name>` with the AgentCore provisioning wrapper. Existing
stacks can retain their previously configured parameter. New stacks without
this option have no S3 access logs or VPC reject logs.

Scope log delivery to the source account and resources. Use the S3 server
access logging service for `paperclip/agentcore/<stack-name>/access/`. For
private deployments also grant VPC Flow Logs delivery to
`paperclip/agentcore/<stack-name>/flow/`. Check delivery, retention, access,
and charges. These logs contain object identifiers and network metadata.
Destroying the lab stack leaves the separate log destination intact.

The context bucket has short-lived runtime assets. Keep S3 versioning off
until the scoped teardown and its validation also handle every object
version and delete marker. A recursive deletion of current objects cannot
empty a versioned bucket. Do not grant the runner broad version-deletion
permissions to bypass this constraint.
