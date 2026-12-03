import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import HtmlWebpackPlugin from 'html-webpack-plugin'
import CopyWebpackPlugin from 'copy-webpack-plugin'
import webpack from 'webpack'

const root = path.dirname(fileURLToPath(import.meta.url))
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))

/*
 * .ts 用 ts loader、.tsx 用 tsx loader，按扩展名自然分派。
 * esbuild 的 TS 解析器能正确识别 `<T>(x) => ...` 泛型箭头函数；如果对 .ts
 * 也使用 tsx loader，会被误判成 JSX。
 */
const tsLoader = {
  loader: 'esbuild-loader',
  options: { loader: 'ts', target: 'es2017' },
}
const tsxLoader = {
  loader: 'esbuild-loader',
  options: { loader: 'tsx', target: 'es2017', jsx: 'automatic' },
}

export default {
  mode: 'production',
  target: ['web', 'es2017'],
  entry: './src/main.tsx',
  output: {
    path: path.resolve(root, 'dist'),
    publicPath: 'auto',
    filename: 'static/js/[name].[contenthash:8].js',
    chunkFilename: 'static/js/async/[name].[contenthash:8].js',
    assetModuleFilename: 'static/media/[name].[contenthash:8][ext]',
    clean: true,
  },
  devtool: false,
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    extensionAlias: { '.js': ['.ts', '.tsx', '.js'] },
    conditionNames: ['worker', '...'],
  },
  module: {
    rules: [
      {
        test: /\.module\.css$/,
        use: [
          'style-loader',
          {
            loader: 'css-loader',
            options: {
              modules: { localIdentName: '[local]-[hash:6]' },
              esModule: false,
            },
          },
        ],
      },
      { test: /\.css$/, exclude: /\.module\.css$/, use: ['style-loader', 'css-loader'] },
      { test: /\.ts$/, exclude: /[\\/]node_modules[\\/]/, use: tsLoader },
      { test: /\.tsx$/, exclude: /[\\/]node_modules[\\/]/, use: tsxLoader },
      {
        test: /\.(?:[cm]?js|jsx)$/,
        exclude: /[\\/]node_modules[\\/]/,
        use: { loader: 'esbuild-loader', options: { loader: 'jsx', target: 'es2017' } },
      },
      { test: /\.(woff2?|ttf|svg)$/, type: 'asset/resource' },
    ],
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: './src/index.html',
      scriptLoading: 'defer',
      meta: { 'application-version': version },
    }),
    new webpack.DefinePlugin({
      __API_ORIGIN__: JSON.stringify('https://api.deepseek.com'),
      'import.meta.env.MODE': JSON.stringify('production'),
      'import.meta.env.DEV': JSON.stringify(false),
    }),
    new CopyWebpackPlugin({
      patterns: [{ from: path.resolve(root, 'LICENSE'), to: 'LICENSE', toType: 'file' }],
    }),
  ],
  optimization: { splitChunks: { chunks: 'async' } },
  performance: { hints: false },
  stats: 'errors-warnings',
}
