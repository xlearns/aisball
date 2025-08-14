'use strict'

if (process.env.NODE_ENV === 'production') {
  module.exports = require('./dist/upload.cjs.prod.js')
} else {
  module.exports = require('./dist/upload.cjs.js')
}
