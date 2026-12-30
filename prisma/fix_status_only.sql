UPDATE "JobProposal" SET status = 'accepted' WHERE status NOT IN ('active', 'accepted', 'canceled');
