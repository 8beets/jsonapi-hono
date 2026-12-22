export default {
  "branches": ["main"],
  "plugins": [
    ["@semantic-release/commit-analyzer", { "preset": "conventionalcommits" }],
    ["@semantic-release/release-notes-generator", { "preset": "conventionalcommits" }],
    ["@semantic-release/npm", { "npmPublish": process.env.PUBLISH_TO_NPM === "true" }],
    ["@semantic-release/github", {
      "successCommentCondition": false,
      "failCommentCondition": false,
      "releasedLabels": false
    }]
  ]
};
