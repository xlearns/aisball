'use strict'

if (process.env.NODE_ENV === 'production') {
  module.exports = require('./dist/network.cjs.prod.js')
} else {
  module.exports = require('./dist/network.cjs.js')
}
