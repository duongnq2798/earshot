# Masks site hostnames, web trigger URLs, account IDs, cloud IDs, Assets workspace IDs, email addresses
# and the person named by forge whoami. Applied by mask.sh, which proof.sh and save-proof.sh pipe
# their output through. test/infra/mask.test.ts holds each rule.
s#(Logged in as )[^(<]+ \(#\1<name> (#g
s#https?://[^ "'<>]*atlassian-dev\.net[^ "'<>]*#<webtrigger-url>#g
s#/x1/[A-Za-z0-9_-]+#/x1/<webtrigger-path>#g
s#[a-z0-9-]+\.atlassian\.net#<demo-site>#g
s#\bone-atlas-[a-z0-9]+\b#<demo-site-name>#g
s#[0-9]{6}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}#<account-id>#g
s#\b[0-9a-f]{24}\b#<account-id>#g
s#(site/|jira:)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}#\1<cloud-id>#g
s#[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}#<email>#g
s#(workspace/|"workspaceId": ?")[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}#\1<workspace-id>#g
s#[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:([0-9a-f]{8}-)#<workspace-id>:\1#g
